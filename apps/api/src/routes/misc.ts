import type { Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { classifyIntent } from "@/lib/ai/intent-classifier";
import { checkHardBlock } from "@/lib/safety/guard-result";
import { email } from "@/lib/email";
import { kv } from "@/lib/cache";
import { reportError } from "@/lib/observability/sentry";
import { SESSION_COOKIE_KEY } from "@/lib/auth/cookie-keys";
import { shouldSecureCookie } from "@/lib/auth/cookie-flags";
import { ensureUserWithPlaceholderProfile } from "@/lib/auth/ensure-placeholder-profile";
import { deleteConversation, ConversationNotOwnedError } from "@/lib/chat/conversations-repo";
import { ensureUserId } from "../auth.js";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function clearSessionCookie(c: Context, withSecure: boolean): void {
  setCookie(c, SESSION_COOKIE_KEY, "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "Lax",
    ...(withSecure ? { secure: shouldSecureCookie() } : {}),
  });
}

const feedbackBody = z.object({
  category: z.enum(["建议", "缺陷", "内容偏离", "其他"]).default("其他"),
  content: z.string().min(1).max(2000),
  contact: z.string().max(120).optional(),
});
const FEEDBACK_RATE_MAX = 5;
const FEEDBACK_RATE_TTL = 24 * 3600;

const intentBody = z.object({ text: z.string().trim().min(1).max(500) });

/**
 * 平移自 app/api 的零散端点：feedback / intent.classify / logout(×2) / dev-login /
 * conversations 删除。挂绝对路径，避免 mount base 混淆。
 */
export function registerMisc(app: Hono): void {
  // ── POST /api/feedback ──
  app.post("/api/feedback", async (c) => {
    const json = await c.req.json().catch(() => null);
    if (json === null) return c.json({ error: "invalid_json" }, 400);
    const parsed = feedbackBody.safeParse(json);
    if (!parsed.success) {
      return c.json({ error: "validation", details: parsed.error.flatten() }, 400);
    }
    const blocked = checkHardBlock({ content: parsed.data.content });
    if (blocked) return c.json(blocked, 400);

    const userId = ensureUserId(c);
    const key = `feedback:${userId}:24h`;
    let count = 0;
    try {
      count = await kv.incr(key, 1);
      if (count === 1) await kv.expire(key, FEEDBACK_RATE_TTL);
    } catch (e) {
      console.warn("[feedback] kv rate-limit failed", e);
    }
    if (count > FEEDBACK_RATE_MAX) {
      return c.json({ error: "rate_limited", retryAfter: "24h" }, 429);
    }

    const to = process.env.FEEDBACK_EMAIL_TO ?? "feedback@qingyun-ai.example";
    const subject = `[福小运 反馈] ${parsed.data.category}`;
    const body = [
      `分类：${parsed.data.category}`,
      `用户：${userId}`,
      parsed.data.contact ? `联系：${parsed.data.contact}` : null,
      "----",
      parsed.data.content,
    ]
      .filter(Boolean)
      .join("\n");
    console.info(
      "[feedback]",
      JSON.stringify({ userId, category: parsed.data.category, len: parsed.data.content.length }),
    );
    try {
      const result = await email.send({
        to,
        subject,
        text: body,
        replyTo:
          parsed.data.contact && /\S+@\S+\.\S+/.test(parsed.data.contact)
            ? parsed.data.contact
            : undefined,
      });
      if (!result.ok) console.warn("[feedback] email send failed", result.reason);
    } catch (e) {
      reportError(e, { route: "/api/feedback", userId });
    }
    return c.json({ ok: true });
  });

  // ── POST /api/intent/classify ──
  app.post("/api/intent/classify", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (body === null) return c.json({ error: "invalid_json" }, 400);
    const parsed = intentBody.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "invalid_input", issues: parsed.error.issues }, 400);
    }
    const blocked = checkHardBlock({ text: parsed.data.text });
    if (blocked) return c.json(blocked, 400);
    const result = await classifyIntent(parsed.data.text);
    return c.json({ intent: result.intent, confidence: result.confidence, source: result.source });
  });

  // ── /api/logout（GET 302 → next；POST JSON）──
  app.get("/api/logout", (c) => {
    const rawNext = c.req.query("next") ?? "/login";
    const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/login";
    clearSessionCookie(c, false);
    return c.redirect(safeNext, 302);
  });
  app.post("/api/logout", (c) => {
    clearSessionCookie(c, false);
    return c.json({ ok: true });
  });

  // ── /api/auth/logout（GET+POST 302 → /）──
  const authLogout = (c: Context) => {
    clearSessionCookie(c, true);
    return c.redirect("/", 302);
  };
  app.get("/api/auth/logout", (c) => authLogout(c));
  app.post("/api/auth/logout", (c) => authLogout(c));

  // ── POST /api/dev-login（dev / BETA_DEV_LOGIN=1）──
  app.post("/api/dev-login", async (c) => {
    const allowedInProd = process.env.BETA_DEV_LOGIN === "1";
    if (process.env.NODE_ENV === "production" && !allowedInProd) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await c.req.json().catch(() => ({}))) as { userId?: string };
    const existingUid = getCookie(c, SESSION_COOKIE_KEY);
    const userId = body.userId ?? existingUid ?? crypto.randomUUID();
    try {
      ensureUserWithPlaceholderProfile(userId);
    } catch (e) {
      return c.json({ error: (e as Error).message ?? "ensureUser 失败" }, 500);
    }
    setCookie(c, SESSION_COOKIE_KEY, userId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: shouldSecureCookie(),
      maxAge: ONE_YEAR_SECONDS,
      path: "/",
    });
    return c.json({ userId });
  });

  // ── DELETE /api/conversations/:id ──
  app.delete("/api/conversations/:id", async (c) => {
    const id = c.req.param("id");
    if (!id) return c.json({ error: "缺少会话 id" }, 400);
    const userId = ensureUserId(c);
    try {
      await deleteConversation(userId, id);
      return c.json({ ok: true });
    } catch (e) {
      if (e instanceof ConversationNotOwnedError) return c.json({ error: e.message }, 404);
      throw e;
    }
  });
}
