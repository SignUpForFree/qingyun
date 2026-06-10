import { ensureUserId } from "@/lib/auth/session";
import { handleTodayRegenerate } from "@/lib/fortune/handlers/regenerate";

/**
 * POST /api/fortune/today/regenerate — fallback reading 升级到 AI 个性化版（SWR）。
 * 核心逻辑收敛在 @qingyun/core lib/fortune/handlers/regenerate，供 Next 与独立后端共用。
 * 客户端入口：components/fortune/ReadingAutoRegen.tsx
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  return handleTodayRegenerate(req, await ensureUserId());
}
