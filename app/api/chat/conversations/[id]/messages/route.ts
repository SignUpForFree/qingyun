import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";
import { ensureUserId } from "@/lib/auth/session";

export const runtime = "nodejs";

/**
 * GET /api/chat/conversations/[id]/messages — 会话历史消息（拆分/小程序补缺）
 *
 * 此前 chat 初始消息由 H5 RSC 在服务端直读 DB 注入；拆分后前端与小程序需 REST 拉取。
 * 校验会话归属当前用户，按时间正序返回。
 *
 * Query: ?limit=（默认 200，上限 500）
 */
interface Ctx {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!id) return NextResponse.json({ error: "缺少会话 id" }, { status: 400 });

  const userId = await ensureUserId();
  const db = getDb();

  const owned = await db
    .select({ id: conversations.id, title: conversations.title })
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.user_id, userId)))
    .limit(1);
  if (!owned[0]) {
    return NextResponse.json({ error: "会话不存在或无权操作" }, { status: 404 });
  }

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 200), 1), 500);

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
    .where(eq(messages.conversation_id, id))
    .orderBy(asc(messages.created_at))
    .limit(limit);

  return NextResponse.json({
    conversationId: id,
    title: owned[0].title,
    messages: rows,
  });
}
