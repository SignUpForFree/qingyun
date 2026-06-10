import { Hono } from "hono";
import { z } from "zod";
import { sendOtp, verifyOtp, isMockOtpBypass, getFixedOtpCode } from "@/lib/auth/phone-otp";
import { loginByPhone } from "@/lib/auth/phone-bind";
import { code2Session, WechatMiniLoginError } from "@/lib/wechat/mini-program";
import { wechatMiniLogin } from "@/lib/wechat/mini-login";
import { signJwt } from "@/lib/auth/jwt";
import { setSession } from "../auth.js";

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
