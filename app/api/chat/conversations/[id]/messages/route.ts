import { NextResponse } from "next/server";
import { ensureUserId } from "@/lib/auth/session";
import { getConversationHistory, ConversationNotFoundError } from "@/lib/chat/history";

export const runtime = "nodejs";

/**
 * GET /api/chat/conversations/[id]/messages — 会话历史消息（拆分/小程序补缺）
 *
 * 此前 chat 初始消息由 H5 RSC 在服务端直读 DB 注入；拆分后前端与小程序需 REST 拉取。
 * 查询逻辑收敛到 @qingyun/core 的 getConversationHistory，H5 与独立后端共用。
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
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 200);

  try {
    const data = await getConversationHistory(userId, id, limit);
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof ConversationNotFoundError) {
      return NextResponse.json({ error: e.message }, { status: 404 });
    }
    throw e;
  }
}
