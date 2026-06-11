import { ensureUserId } from "@/lib/auth/session";
import { handleFortuneDetail } from "@/lib/fortune/handlers/detail";

export const runtime = "nodejs";

/**
 * GET /api/fortune/detail?date=&scope= — 运势详情（日/周/月）
 *
 * 逻辑全部在 @/lib/fortune/handlers/detail，供 Next 与独立后端共用。
 */
export async function GET(req: Request): Promise<Response> {
  const userId = await ensureUserId();
  return handleFortuneDetail(req, userId);
}
