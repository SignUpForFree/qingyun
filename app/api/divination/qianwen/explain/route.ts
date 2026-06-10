import { ensureUserId } from "@/lib/auth/session";
import { handleQianwenExplainTurn } from "@/lib/divination/handlers/qianwen-explain";

/**
 * /api/divination/qianwen/explain — 抽签 step3 AI 流式解读 (M2.17)
 * 核心逻辑收敛在 @qingyun/core lib/divination/handlers/qianwen-explain。
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  return handleQianwenExplainTurn(req, await ensureUserId());
}
