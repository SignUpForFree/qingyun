import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryExtractions } from "@/lib/db/schema";

/** 该会话最近一次萃取处理到的消息游标（用于幂等 + 增量） */
export async function getLastCursor(conversationId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ msg_cursor: memoryExtractions.msg_cursor })
    .from(memoryExtractions)
    .where(eq(memoryExtractions.conversation_id, conversationId))
    .orderBy(desc(memoryExtractions.msg_cursor))
    .limit(1);
  return row?.msg_cursor ?? 0;
}

export async function hasExtraction(conversationId: string, cursor: number): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ id: memoryExtractions.id })
    .from(memoryExtractions)
    .where(
      and(
        eq(memoryExtractions.conversation_id, conversationId),
        eq(memoryExtractions.msg_cursor, cursor),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function recordExtraction(args: {
  conversationId: string;
  cursor: number;
  status: "ok" | "skipped" | "error";
  rawOutput?: string;
}): Promise<void> {
  const db = getDb();
  await db
    .insert(memoryExtractions)
    .values({
      conversation_id: args.conversationId,
      msg_cursor: args.cursor,
      status: args.status,
      raw_output: args.rawOutput ?? null,
    })
    .onConflictDoNothing();
}
