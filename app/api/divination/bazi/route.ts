import { ensureUserId } from "@/lib/auth/session";
import { handleBaziTurn } from "@/lib/divination/handlers/bazi";

/**
 * /api/divination/bazi — 八字端点 (M2.19)
 * 核心逻辑收敛在 @qingyun/core lib/divination/handlers/bazi，供 Next 与独立后端共用。
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  return handleBaziTurn(req, await ensureUserId());
}
