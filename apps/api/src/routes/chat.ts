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
import { buildChatStream, parseIntentQuery, prepareChatTurn } from "@/lib/chat/turn";
import { emptyChatEntry, handleChatEntry } from "@/lib/chat/entry";
import { ensureUserWithPlaceholderProfile } from "@/lib/auth/ensure-placeholder-profile";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import type { Intent } from "@/types/domain";
import { ensureUserId, resolveUserId, serializeSessionCookie } from "../auth.js";

/** /api/chat 下的端点：流式 POST /（SSE）+ 非流式 set-profile / sync。 */
export const chat = new Hono();

/**
 * POST /api/chat — SSE 流式对话（平移自单体 app/api/chat）。
 *
 * 复用 @qingyun/core lib/chat/turn：prepareChatTurn → buildChatStream。
 * 匿名首访需铸 uid，流式端点返回裸 Response（绕过 Hono context），故 Set-Cookie 手动塞。
 */
chat.post("/", async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "请求体不是合法 JSON" }, 400);
  }

  const existing = resolveUserId(c);
  const userId = existing ?? crypto.randomUUID();
  // dev 自愈：cookie 有 uid 但 db 没该 user（db:reset 后旧 qy_uid）或匿名首访，
  // 先幂等 bootstrap 占位 user/profile，避免 conversations FK 500（与单体 ensureUserId 一致）。
  // 生产态不落库：/api/chat 由 middleware 保证已登录真实用户。
  if (process.env.NODE_ENV !== "production") {
    ensureUserWithPlaceholderProfile(userId);
  }
  const overrideIntent = parseIntentQuery(new URL(c.req.url).searchParams.get("intent"));
  const prep = await prepareChatTurn(userId, raw, overrideIntent);
  if (!prep.ok) {
    return new Response(JSON.stringify(prep.body), {
      status: prep.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { stream, headers } = buildChatStream(prep);
  const respHeaders = new Headers(headers);
  if (!existing) respHeaders.append("Set-Cookie", serializeSessionCookie(userId));
  return new Response(stream, { headers: respHeaders });
});

/**
 * GET /api/chat/entry — /chat 入口数据（续会话/初始消息/默认档）。
 * 不自动铸 uid：未登录时 dev 返回空入口，prod → 401。
 */
chat.get("/entry", (c) => {
  const userId = resolveUserId(c);
  if (!userId) {
    if (process.env.NODE_ENV === "production") return c.json({ error: "未登录" }, 401);
    return c.json(emptyChatEntry());
  }
  return handleChatEntry(c.req.raw, userId);
});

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
