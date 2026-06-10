import "server-only";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";
import { classifyIntent } from "@/lib/ai/intent-classifier";
import { checkRateLimit } from "@/lib/ai/check-rate-limit";
import { formatRateLimitDeniedMessage } from "@/lib/ai/rate-limit";
import { checkHardBlock, type ContentBlockedBody } from "@/lib/safety/guard-result";
import { shouldSummarize, summarize } from "@/lib/ai/summarizer";
import { maybeExtract } from "@/lib/memory";
import { routeIntent } from "@/lib/chat/router";
import { frame, heartbeat, safeEnqueue, SSE_HEADERS } from "@/lib/chat/sse";
import type { Intent } from "@/types/domain";

/**
 * /api/chat 的核心轮次逻辑，从 app/api/chat/route.ts 抽出供 Next 与独立后端（Hono）共用。
 *
 * 拆成两段：
 *   1. prepareChatTurn —— 校验/安全/限流/ensure conversation/写 user message。
 *      userId 由各框架自行解析后传入（Next: next/headers cookie；Hono: cookie+Bearer）。
 *   2. buildChatStream —— 构造 SSE ReadableStream（meta → routeIntent → done，
 *      25s heartbeat + 客户端断流 abort + finally 收尾 summarize/extract）。
 *
 * 输出仍是 SSE 字节帧；小程序 stream.js 已能解析 SSE 分块流。
 */

const HEARTBEAT_MS = 25_000;

const INTENT_LABEL: Record<string, string> = {
  chat: "聊天",
  divination: "抽签",
  bazi: "八字",
  meihua: "梅花",
  dream: "解梦",
};

export const chatBodySchema = z.object({
  conversationId: z.string().min(1).nullish(),
  text: z.string().min(1, "消息不能为空").max(2000, "消息超过 2000 字"),
});

export const VALID_INTENT_QUERY = [
  "divination",
  "dream",
  "bazi",
  "meihua",
  "chat",
] as const;

/** 把 ?intent= query 值收敛成合法 Intent（非法/缺省 → null，回落分类器）。 */
export function parseIntentQuery(v: string | null | undefined): Intent | null {
  if (!v) return null;
  return (VALID_INTENT_QUERY as readonly string[]).includes(v) ? (v as Intent) : null;
}

export interface ChatTurnFailure {
  ok: false;
  status: number;
  body: { error: string } | ContentBlockedBody;
}
export interface ChatTurnReady {
  ok: true;
  userId: string;
  conversationId: string;
  intent: Intent;
  source: string;
  text: string;
}
export type ChatTurnPrep = ChatTurnReady | ChatTurnFailure;

export async function prepareChatTurn(
  userId: string,
  raw: unknown,
  overrideIntent: Intent | null,
): Promise<ChatTurnPrep> {
  const parsed = chatBodySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, status: 400, body: { error: parsed.error.issues[0]?.message ?? "校验失败" } };
  }
  const { conversationId: incomingConvId, text } = parsed.data;

  const blocked = checkHardBlock({ text });
  if (blocked) return { ok: false, status: 400, body: blocked };

  // 先分类再限额，按实际 intent 限额（bazi/meihua/dream/divination 各自额度）
  const cls = overrideIntent
    ? { intent: overrideIntent, confidence: 1, source: "query" as const }
    : await classifyIntent(text);
  const intent: Intent = cls.intent;

  const limit = await checkRateLimit(userId, intent);
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      body: { error: formatRateLimitDeniedMessage(intent, limit, INTENT_LABEL[intent] ?? intent) },
    };
  }

  const db = getDb();
  let convId = incomingConvId ?? null;
  if (convId) {
    const owned = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.user_id, userId)))
      .limit(1);
    if (!owned[0]) return { ok: false, status: 404, body: { error: "会话不存在" } };
  } else {
    const [created] = await db
      .insert(conversations)
      .values({ user_id: userId, profile_id: null, title: text.slice(0, 10) })
      .returning({ id: conversations.id });
    convId = created?.id ?? null;
    if (!convId) return { ok: false, status: 500, body: { error: "创建会话失败" } };
  }
  const finalConvId: string = convId;

  await db.insert(messages).values({
    conversation_id: finalConvId,
    role: "user",
    content: text,
    intent,
  });
  await db
    .update(conversations)
    .set({ last_intent: intent, last_message_at: new Date().toISOString() })
    .where(eq(conversations.id, finalConvId));

  return { ok: true, userId, conversationId: finalConvId, intent, source: cls.source, text };
}

export function buildChatStream(ready: ChatTurnReady): {
  stream: ReadableStream<Uint8Array>;
  headers: Record<string, string>;
} {
  const { userId, conversationId, intent, source, text } = ready;
  const ac = new AbortController();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let heartbeatId: ReturnType<typeof setInterval> | null = setInterval(() => {
        safeEnqueue(controller, heartbeat());
      }, HEARTBEAT_MS);
      const stopHeartbeat = () => {
        if (heartbeatId) {
          clearInterval(heartbeatId);
          heartbeatId = null;
        }
      };

      safeEnqueue(controller, frame("meta", { conversationId, intent, source }));

      try {
        await routeIntent({ controller, conversationId, userId, text, intent, abortSignal: ac.signal });
        safeEnqueue(controller, frame("done", {}));
      } catch (e) {
        if ((e as Error)?.name !== "AbortError") {
          if (process.env.NODE_ENV !== "production") console.error("/api/chat 失败", e);
          safeEnqueue(controller, frame("error", { message: "AI 卡了一下，请稍后再试", retryable: true }));
        }
      } finally {
        stopHeartbeat();
        try {
          controller.close();
        } catch {
          /* 已 close 不致命 */
        }
        void maybeSummarize(conversationId);
        void maybeExtract({ conversationId, lastIntent: intent });
      }
    },
    cancel() {
      ac.abort(new DOMException("Client disconnected", "AbortError"));
    },
  });

  return { stream, headers: { ...SSE_HEADERS } };
}

async function maybeSummarize(convId: string) {
  try {
    const db = getDb();
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);
    if (!conv) return;
    const allMsgs = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.conversation_id, convId));
    if (shouldSummarize(allMsgs.length, conv.summary_msg_count ?? 0)) {
      await summarize(convId);
    }
  } catch (e) {
    if (process.env.NODE_ENV !== "production") console.error("maybeSummarize failed", e);
  }
}
