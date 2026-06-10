import { ensureUserId } from "@/lib/auth/session";
import { handleQianwenTurn } from "@/lib/divination/handlers/qianwen";

/**
 * /api/divination/qianwen — 抽签 step1 & step2 (M2.16)
 * 核心逻辑收敛在 @qingyun/core lib/divination/handlers/qianwen，供 Next 与独立后端共用。
 */
export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleQianwenTurn(req, await ensureUserId());
}
