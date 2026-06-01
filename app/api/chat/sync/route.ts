import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";
import { ensureUserId } from "@/lib/auth/session";
import { classifyIntent } from "@/lib/ai/intent-classifier";
import { checkRateLimit } from "@/lib/ai/check-rate-limit";
import { formatRateLimitDeniedMessage } from "@/lib/ai/rate-limit";
import { guardTexts } from "@/lib/safety/guard";
import { syncChatReply } from "@/lib/chat/sync-reply";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import type { Intent } from "@/types/domain";

/**
 * POST /api/chat/sync — 非流式对话（小程序 / 不支持 SSE 的客户端）
 *
 * Body：{ conversationId?: string|null, text: string (1-2000) }
 * Response：{ conversationId, assistant?, retracted?, code?, message? }
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  conversationId: z.string().min(1).nullish(),
  text: z.string().min(1, "消息不能为空").max(2000, "消息超过 2000 字"),
});

export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return jsonError("请求体不是合法 JSON", 400);
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "校验失败", 400);
  }
  const { conversationId: incomingConvId, text } = parsed.data;

  const safetyFail = guardTexts({ text });
  if (safetyFail) return safetyFail;

  const userId = await ensureUserId();
  const cls = await classifyIntent(text);
  const intent: Intent = cls.intent;

  const limit = await checkRateLimit(userId, intent);
  if (!limit.allowed) {
    return jsonError(
      formatRateLimitDeniedMessage(intent, limit, intent),
      429,
    );
  }

  if (intent !== "chat") {
    return NextResponse.json({
      conversationId: incomingConvId,
      intent,
      guideRequired: true,
      message: "请使用 H5 对话页完成该功能引导",
    });
  }

  const db = getDb();
  let convId = incomingConvId ?? null;
  if (convId) {
    const owned = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.user_id, userId)))
      .limit(1);
    if (!owned[0]) {
      return jsonError("会话不存在", 404);
    }
  } else {
    const [created] = await db
      .insert(conversations)
      .values({
        user_id: userId,
        profile_id: null,
        title: text.slice(0, 10),
      })
      .returning({ id: conversations.id });
    convId = created?.id ?? null;
    if (!convId) return jsonError("创建会话失败", 500);
  }

  await db.insert(messages).values({
    conversation_id: convId,
    role: "user",
    content: text,
    intent,
  });

  await db
    .update(conversations)
    .set({ last_intent: intent, last_message_at: new Date().toISOString() })
    .where(eq(conversations.id, convId));

  try {
    const result = await syncChatReply({
      conversationId: convId,
      userId,
      text,
    });

    if (result.retracted) {
      return NextResponse.json({
        conversationId: convId,
        retracted: true,
        code: result.code ?? CONTENT_BLOCKED_CODE,
        message: result.message,
        retract: { scope: "assistant_turn" },
      });
    }

    return NextResponse.json({
      conversationId: convId,
      assistant: result.assistant,
      tokens: result.tokens,
    });
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[/api/chat/sync] failed", e);
    }
    return jsonError("AI 卡了一下，请稍后再试", 500);
  }
}

function jsonError(message: string, status: number): Response {
  return NextResponse.json({ error: message }, { status });
}
