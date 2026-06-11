import { Hono } from "hono";
import { getSubscription } from "@/lib/subscription/repository";
import { ensureUserWithPlaceholderProfile } from "@/lib/auth/ensure-placeholder-profile";
import { ensureUserId, resolveUserId } from "../auth.js";

/** 当前用户杂项（平移自 app/api/me/*）。 */
export const me = new Hono();

me.get("/subscription", async (c) => {
  const userId = ensureUserId(c);
  const sub = await getSubscription(userId);
  return c.json(sub);
});

// 幂等保证 user + 默认占位档存在（onboarding 兜底）。未登录 no-op。
me.post("/ensure-profile", (c) => {
  const userId = resolveUserId(c);
  if (userId) {
    try {
      ensureUserWithPlaceholderProfile(userId);
    } catch (e) {
      console.error("[ensure-profile] failed", e);
    }
  }
  return c.json({ ok: true });
});
