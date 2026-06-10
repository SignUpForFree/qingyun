import { ensureUserId } from "@/lib/auth/session";
import { handleMeihuaTurn } from "@/lib/divination/handlers/meihua";

/**
 * /api/divination/meihua — 梅花易数 (M2.20)
 * 核心逻辑收敛在 @qingyun/core lib/divination/handlers/meihua，供 Next 与独立后端共用。
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  return handleMeihuaTurn(req, await ensureUserId());
}
