import { Hono } from "hono";
import { z } from "zod";
import { classifyIntent } from "@/lib/ai/intent-classifier";
import { checkRateLimit } from "@/lib/ai/check-rate-limit";
import { formatRateLimitDeniedMessage } from "@/lib/ai/rate-limit";
import { syncChatReply } from "@/lib/chat/sync-reply";
import {
  setConversationProfile,
  ProfileOrConversationMissingError,
  prepareSyncTurn,
  ConversationNotOwnedError,
} from "@/lib/chat/conversations-repo";
import { checkHardBlock } from "@/lib/safety/guard-result";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import type { Intent } from "@/types/domain";
import { ensureUserId } from "../auth.js";

/** /api/chat 下的非流式端点（set-profile + sync）。流式 /api/chat 见 routes/chat-stream。 */
export const chat = new Hono();

const setProfileSchema = z.object({
  conversationId: z.string().min(1),
  profileId: z.string().min(1),
});

chat.post("/set-profile", async (c) => {
  const raw = await c.req.json().catch(() => null);
  if (raw === null) return c.json({ error: "请求体不是合法 JSON" }, 400);
  const parsed = setProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "校验失败" }, 400);
  }
  const userId = ensureUserId(c);
  const { conversationId, profileId } = parsed.data;
  try {
    await setConversationProfile(userId, conversationId, profileId);
    return c.json({ ok: true, conversationId, profileId });
  } catch (e) {
    if (e instanceof ProfileOrConversationMissingError) return c.json({ error: e.message }, 404);
    throw e;
  }
});

const syncSchema = z.object({
  conversationId: z.string().min(1).nullish(),
  text: z.string().min(1, "消息不能为空").max(2000, "消息超过 2000 字"),
});

/**
 * POST /api/chat/sync — 非流式对话（小程序 / 不支持 SSE 的客户端）。
 * 与单体 app/api/chat/sync 行为对齐：仅 intent=chat 出 AI 回复，其余引导走 H5。
 */
chat.post("/sync", async (c) => {
  const raw = await c.req.json().catch(() => null);
  if (raw === null) return c.json({ error: "请求体不是合法 JSON" }, 400);
  const parsed = syncSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "校验失败" }, 400);
  }
  const { conversationId: incomingConvId, text } = parsed.data;

  const blocked = checkHardBlock({ text });
  if (blocked) return c.json(blocked, 400);

  const userId = ensureUserId(c);
  const cls = await classifyIntent(text);
  const intent: Intent = cls.intent;

  const limit = await checkRateLimit(userId, intent);
  if (!limit.allowed) {
    return c.json({ error: formatRateLimitDeniedMessage(intent, limit, intent) }, 429);
  }

  if (intent !== "chat") {
    return c.json({
      conversationId: incomingConvId,
      intent,
      guideRequired: true,
      message: "请使用 H5 对话页完成该功能引导",
    });
  }

  let convId: string;
  try {
    convId = await prepareSyncTurn(userId, incomingConvId, text, intent);
  } catch (e) {
    if (e instanceof ConversationNotOwnedError) return c.json({ error: "会话不存在" }, 404);
    return c.json({ error: "创建会话失败" }, 500);
  }

  try {
    const result = await syncChatReply({ conversationId: convId, userId, text });
    if (result.retracted) {
      return c.json({
        conversationId: convId,
        retracted: true,
        code: result.code ?? CONTENT_BLOCKED_CODE,
        message: result.message,
        retract: { scope: "assistant_turn" },
      });
    }
    return c.json({ conversationId: convId, assistant: result.assistant, tokens: result.tokens });
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[/api/chat/sync] failed", e);
    }
    return c.json({ error: "AI 卡了一下，请稍后再试" }, 500);
  }
});
