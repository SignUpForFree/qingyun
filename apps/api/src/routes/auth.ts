import crypto from "node:crypto";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { sendOtp, verifyOtp, isMockOtpBypass, getFixedOtpCode } from "@/lib/auth/phone-otp";
import { loginByPhone } from "@/lib/auth/phone-bind";
import { code2Session, WechatMiniLoginError } from "@/lib/wechat/mini-program";
import { wechatMiniLogin } from "@/lib/wechat/mini-login";
import {
  buildAuthorizeUrl,
  verifyState,
  exchangeCodeForToken,
  fetchUserinfo,
  type OAuthTokenResp,
} from "@/lib/wechat/oauth";
import { wechatOAuthLogin } from "@/lib/wechat/oauth-login";
import { signJwt, JwtError, verifyJwt } from "@/lib/auth/jwt";
import { setSession } from "../auth.js";

function safeRedirectPath(to: string | undefined): string {
  const path = to?.trim() || "/";
  if (!path.startsWith("/") || path.startsWith("//")) return "/";
  return path;
}

async function bridgeFromToken(c: Context, token: string, to: string) {
  try {
    const payload = verifyJwt(token);
    setSession(c, payload.sub);
    return c.redirect(to, 302);
  } catch (e) {
    if (e instanceof JwtError) return c.json({ error: "invalid_token" }, 401);
    throw e;
  }
}

/** 登录前的公开认证端点（平移自 app/api/auth/*）。挂 /api/auth。 */
export const authRoutes = new Hono();

const SendBody = z.object({
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/, "phone 必须 E.164 形式 +CCNNNNNNN"),
});
const VerifyBody = z.object({
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/),
  code: z.string().regex(/^\d{6}$/),
});
const MiniBody = z.object({
  code: z.string().min(1),
  nickname: z.string().max(64).optional(),
  avatarUrl: z.string().url().optional().or(z.literal("")),
});

// 登录用发码（公开）
authRoutes.post("/phone/send-otp", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = SendBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const result = await sendOtp(parsed.data.phone);
  if (!result.sent) {
    if (result.cooldownMs) return c.json({ error: "rate_limited", cooldownMs: result.cooldownMs }, 429);
    return c.json({ error: "sms_failed", reason: result.reason ?? "unknown" }, 502);
  }
  return c.json({ ok: true, mock: isMockOtpBypass(), fixedCode: getFixedOtpCode() });
});

// 登录验码（公开，成功写 qy_uid cookie）
authRoutes.post("/phone/verify", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = VerifyBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const { phone, code } = parsed.data;
  const result = await verifyOtp(phone, code);
  if (!result.ok) {
    const status = result.reason === "too_many_attempts" ? 429 : 400;
    return c.json({ error: result.reason }, status);
  }
  const { userId, isNew } = await loginByPhone(phone);
  setSession(c, userId);
  return c.json({ userId, isNew });
});

// 小程序登录（公开，返回 JWT；不写 cookie）
authRoutes.post("/wechat-mini", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = MiniBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const { code, nickname, avatarUrl } = parsed.data;
  let session: Awaited<ReturnType<typeof code2Session>>;
  try {
    session = await code2Session(code);
  } catch (e) {
    if (e instanceof WechatMiniLoginError) {
      return c.json(
        { error: "wechat_login_failed", errcode: e.errcode, message: e.message },
        e.errcode === 40029 ? 401 : 502,
      );
    }
    throw e;
  }

  const { userId, isNew } = await wechatMiniLogin(session, { nickname, avatarUrl });
  const jwt = signJwt({ sub: userId }, { expiresInSec: 30 * 24 * 60 * 60 });
  return c.json({ uid: userId, jwt, isNew });
});

// 小程序 web-view → H5：JWT 换 qy_uid Cookie（GET 302 或 POST JSON）
authRoutes.get("/mini-bridge", async (c) => {
  const token = c.req.query("t") ?? c.req.query("token") ?? "";
  const to = safeRedirectPath(c.req.query("to"));
  if (!token) return c.text("missing token", 400);
  return bridgeFromToken(c, token, to);
});

authRoutes.post("/mini-bridge", async (c) => {
  const json = await c.req.json().catch(() => null);
  const token = typeof json?.token === "string" ? json.token.trim() : "";
  if (!token) return c.json({ error: "missing_token" }, 400);
  try {
    const payload = verifyJwt(token);
    setSession(c, payload.sub);
    return c.json({ ok: true, uid: payload.sub });
  } catch (e) {
    if (e instanceof JwtError) return c.json({ error: "invalid_token" }, 401);
    throw e;
  }
});

// 微信网页 OAuth 入口（302 → 微信授权页）
authRoutes.get("/wechat", (c) => {
  const nonce = crypto.randomBytes(8).toString("hex");
  try {
    return c.redirect(buildAuthorizeUrl(nonce), 302);
  } catch (err) {
    return c.json(
      {
        error: "wechat_oauth_pending",
        message: "微信授权暂未开放，请稍后再试",
        detail: err instanceof Error ? err.message : String(err),
      },
      503,
    );
  }
});

// 微信网页 OAuth 回调（验 state → 换 token → userinfo → upsert → 写 cookie 302）
authRoutes.get("/wechat/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!state) return c.text("missing state", 400);
  if (!code) return c.text("missing code", 400);

  const v = verifyState(state);
  if (!v.ok) return c.text(`invalid state: ${v.reason}`, 401);

  let token: OAuthTokenResp;
  try {
    token = await exchangeCodeForToken(code);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/errcode\s*40029/.test(msg)) return c.redirect("/api/auth/wechat", 302);
    throw e;
  }

  const info = await fetchUserinfo(token.access_token, token.openid);
  const { userId, isFirstTime } = await wechatOAuthLogin(info);
  setSession(c, userId);
  return c.redirect(isFirstTime ? "/onboarding" : "/", 302);
});
