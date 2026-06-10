import { ensureUserId } from "@/lib/auth/session";
import { handleWeeklyRegenerate } from "@/lib/fortune/handlers/regenerate";

/**
 * POST /api/fortune/weekly/regenerate — weekly fallback reading 升级到 AI（SWR）。
 * 核心逻辑收敛在 @qingyun/core lib/fortune/handlers/regenerate。
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  return handleWeeklyRegenerate(req, await ensureUserId());
}
