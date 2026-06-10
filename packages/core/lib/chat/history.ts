import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";

export interface ConversationHistory {
  conversationId: string;
  title: string | null;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    intent: string | null;
    metadata: string | null;
    created_at: string;
  }>;
}

export class ConversationNotFoundError extends Error {
  constructor() {
    super("会话不存在或无权操作");
    this.name = "ConversationNotFoundError";
  }
}

/**
 * 拉取某会话的历史消息（校验归属当前用户，按时间正序）。
 *
 * 被 H5（app/api）与独立后端（apps/api）共用，避免查询逻辑漂移。
 */
export async function getConversationHistory(
  userId: string,
  conversationId: string,
  limit = 200,
): Promise<ConversationHistory> {
  const db = getDb();
  const owned = await db
    .select({ id: conversations.id, title: conversations.title })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.user_id, userId)))
    .limit(1);
  if (!owned[0]) throw new ConversationNotFoundError();

  const safeLimit = Math.min(Math.max(limit, 1), 500);
  const rows = await db
    .select({
      id: messages.id,
      role: messages.role,
      content: messages.content,
      intent: messages.intent,
      metadata: messages.metadata,
      created_at: messages.created_at,
    })
    .from(messages)
    .where(eq(messages.conversation_id, conversationId))
    .orderBy(asc(messages.created_at))
    .limit(safeLimit);

  return { conversationId, title: owned[0].title, messages: rows };
}
