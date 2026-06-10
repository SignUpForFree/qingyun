import { ensureUserId } from "@/lib/auth/session";
import { handleDreamTurn } from "@/lib/divination/handlers/dream";

/**
 * /api/divination/dream — 解梦 fast / precise 双模 (M2.18)
 * 核心逻辑收敛在 @qingyun/core lib/divination/handlers/dream。
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  return handleDreamTurn(req, await ensureUserId());
}
