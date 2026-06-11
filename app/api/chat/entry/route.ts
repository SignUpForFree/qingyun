import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth/session";
import { emptyChatEntry, handleChatEntry } from "@/lib/chat/entry";

export const runtime = "nodejs";

/**
 * GET /api/chat/entry?cid=&t= — /chat 入口数据（去 RSC 直读）
 *
 * 续最近会话 / 校验归属 / 拉初始消息 + 默认档昵称头像。逻辑在 @/lib/chat/entry。
 * 未登录：dev 返回空入口（前端 ChatWindow 走 dev bootstrap）；prod → 401。
 */
export async function GET(req: Request): Promise<Response> {
  const userId = await getCurrentUserId();
  if (!userId) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("unauthorized", { status: 401 });
    }
    return NextResponse.json(emptyChatEntry());
  }
  return handleChatEntry(req, userId);
}
