import { Hono } from "hono";
import { z } from "zod";
import { getConversationHistory, ConversationNotFoundError } from "@/lib/chat/history";
import {
  listConversations,
  createConversation,
  searchConversations,
  SearchQueryError,
} from "@/lib/chat/conversations-repo";
import { ensureUserId } from "../auth.js";

/** 会话列表 / 搜索 / 创建 / 历史（平移自 app/api/chat/conversations*）。 */
export const conversations = new Hono();

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  intent: z.enum(["chat", "divination", "dream", "bazi", "meihua"]).optional(),
});

const postBodySchema = z
  .object({
    title: z.string().trim().max(60).optional(),
    intent: z.enum(["chat", "divination", "dream", "bazi", "meihua"]).optional(),
  })
  .optional();

const searchSchema = z.object({ q: z.string().trim().min(2).max(60) });

conversations.get("/", async (c) => {
  const parsed = listQuerySchema.safeParse({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
    intent: c.req.query("intent"),
  });
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "参数错误" }, 400);
  }
  const userId = ensureUserId(c);
  return c.json(await listConversations(userId, parsed.data));
});

conversations.post("/", async (c) => {
  let raw: unknown = {};
  const text = await c.req.text();
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      return c.json({ error: "请求体不是合法 JSON" }, 400);
    }
  }
  const parsed = postBodySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "校验失败" }, 400);
  }
  const userId = ensureUserId(c);
  return c.json(await createConversation(userId, parsed.data ?? {}), 201);
});

conversations.get("/search", (c) => {
  const parsed = searchSchema.safeParse({ q: c.req.query("q") ?? "" });
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "请输入 2 字以上关键词" }, 400);
  }
  const userId = ensureUserId(c);
  try {
    const items = searchConversations(userId, parsed.data.q);
    return c.json({ items, q: parsed.data.q, count: items.length });
  } catch (e) {
    if (e instanceof SearchQueryError) return c.json({ error: e.message }, 400);
    throw e;
  }
});

conversations.get("/:id/messages", async (c) => {
  const id = c.req.param("id");
  if (!id) return c.json({ error: "缺少会话 id" }, 400);
  const userId = ensureUserId(c);
  const limit = Number(c.req.query("limit") ?? 200);
  try {
    return c.json(await getConversationHistory(userId, id, limit));
  } catch (e) {
    if (e instanceof ConversationNotFoundError) return c.json({ error: e.message }, 404);
    throw e;
  }
});
