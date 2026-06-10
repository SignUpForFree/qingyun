import { NextResponse } from "next/server";
import { ensureUserId } from "@/lib/auth/session";
import { deleteConversation, ConversationNotOwnedError } from "@/lib/chat/conversations-repo";

/**
 * DELETE /api/conversations/[id] — 删除会话（含级联 messages + divination_records）
 *
 * 归属校验 + 删除逻辑收敛到 @qingyun/core 的 conversations-repo（ON DELETE CASCADE 级联）。
 */
export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json({ error: "缺少会话 id" }, { status: 400 });
  }
  const userId = await ensureUserId();
  try {
    await deleteConversation(userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ConversationNotOwnedError) {
      return NextResponse.json({ error: e.message }, { status: 404 });
    }
    throw e;
  }
}
