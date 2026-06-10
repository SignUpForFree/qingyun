import { Hono } from "hono";
import { handleBaziTurn } from "@/lib/divination/handlers/bazi";
import { handleMeihuaTurn } from "@/lib/divination/handlers/meihua";
import { handleDreamTurn } from "@/lib/divination/handlers/dream";
import { handleQianwenTurn } from "@/lib/divination/handlers/qianwen";
import { handleQianwenExplainTurn } from "@/lib/divination/handlers/qianwen-explain";
import { ensureUserWithPlaceholderProfile } from "@/lib/auth/ensure-placeholder-profile";
import { resolveUserId } from "../auth.js";

/**
 * /api/divination/* —— 抽签 / 八字 / 梅花 / 解梦（平移自单体 app/api/divination/*）。
 *
 * 业务逻辑全部收敛在 @qingyun/core lib/divination/handlers/*，handler 返回标准 Response
 * （含 SSE ReadableStream），这里只解析 userId 后委托。
 *
 * userId：cookie/Bearer 解析；这些端点都要求 conversationId 归属当前用户，匿名/陌生用户
 * 会在 requireConversationOwned 处 404，无需在流式裸 Response 上补 Set-Cookie。
 * dev 下 bootstrap 占位 user 防 db:reset 后的 FK（与单体 ensureUserId 一致）。
 */
export const divination = new Hono();

function resolveUserForDivination(c: Parameters<typeof resolveUserId>[0]): string {
  const userId = resolveUserId(c) ?? crypto.randomUUID();
  if (process.env.NODE_ENV !== "production") {
    ensureUserWithPlaceholderProfile(userId);
  }
  return userId;
}

divination.post("/bazi", (c) => handleBaziTurn(c.req.raw, resolveUserForDivination(c)));
divination.post("/meihua", (c) => handleMeihuaTurn(c.req.raw, resolveUserForDivination(c)));
divination.post("/dream", (c) => handleDreamTurn(c.req.raw, resolveUserForDivination(c)));
divination.post("/qianwen", (c) => handleQianwenTurn(c.req.raw, resolveUserForDivination(c)));
divination.post("/qianwen/explain", (c) =>
  handleQianwenExplainTurn(c.req.raw, resolveUserForDivination(c)),
);
