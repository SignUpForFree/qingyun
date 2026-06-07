import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations } from "@/lib/db/schema";

/**
 * 取该用户最近一次会话（单会话内可混用抽签/解梦/八字/测算）。
 */
export async function findLatestConversationId(userId: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.user_id, userId))
    .orderBy(desc(conversations.last_message_at), desc(conversations.created_at))
    .limit(1);
  return row?.id ?? null;
}
