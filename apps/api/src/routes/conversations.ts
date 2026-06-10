import { Hono } from "hono";
import { getConversationHistory, ConversationNotFoundError } from "@/lib/chat/history";
import { ensureUserId } from "../auth.js";

/** 会话历史（平移自 app/api/chat/conversations/[id]/messages）。 */
export const conversations = new Hono();

conversations.get("/:id/messages", async (c) => {
  const id = c.req.param("id");
  if (!id) return c.json({ error: "缺少会话 id" }, 400);
  const userId = ensureUserId(c);
  const limit = Number(c.req.query("limit") ?? 200);
  try {
    const data = await getConversationHistory(userId, id, limit);
    return c.json(data);
  } catch (e) {
    if (e instanceof ConversationNotFoundError) {
      return c.json({ error: e.message }, 404);
    }
    throw e;
  }
});
