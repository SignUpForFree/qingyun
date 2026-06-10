import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { z } from "zod";
import { deleteAccount, exportAccount } from "@/lib/account/repo";
import { reportError } from "@/lib/observability/sentry";
import { SESSION_COOKIE_KEY } from "@/lib/auth/cookie-keys";
import { ensureUserId } from "../auth.js";

/** 账号注销 / 导出（平移自 app/api/me/account/*）。挂 /api/me/account。 */
export const account = new Hono();

const deleteBody = z.object({ confirm: z.literal("DELETE") });

account.post("/delete", async (c) => {
  const json = await c.req.json().catch(() => ({}));
  const parsed = deleteBody.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "must_confirm", hint: 'body.confirm 必须为 "DELETE"' }, 400);
  }
  const userId = ensureUserId(c);
  try {
    deleteAccount(userId);
  } catch (e) {
    reportError(e, { route: "/api/me/account/delete", userId });
    return c.json({ error: "delete_failed" }, 500);
  }
  setCookie(c, SESSION_COOKIE_KEY, "", {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 0,
  });
  return c.json({ ok: true });
});

account.get("/export", async (c) => {
  const userId = ensureUserId(c);
  const payload = await exportAccount(userId);
  if (!payload) return c.json({ error: "user_not_found" }, 404);
  const body = JSON.stringify(payload, null, 2);
  const filename = `qingyun-export-${userId.slice(0, 8)}-${Date.now()}.json`;
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
