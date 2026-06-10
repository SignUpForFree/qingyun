import { Hono } from "hono";
import { getSubscription } from "@/lib/subscription/repository";
import { ensureUserId } from "../auth.js";

/** 当前用户杂项（平移自 app/api/me/*）。 */
export const me = new Hono();

me.get("/subscription", async (c) => {
  const userId = ensureUserId(c);
  const sub = await getSubscription(userId);
  return c.json(sub);
});
