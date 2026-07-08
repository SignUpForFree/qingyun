import { Hono } from "hono";
import { z } from "zod";
import { sendOtp, verifyOtp } from "@/lib/auth/phone-otp";
import { bindPhone, PhoneAlreadyBoundError } from "@/lib/auth/phone-bind";
import { wechatPhoneLoginOrBind } from "@/lib/auth/wechat-phone-login";
import { signJwt } from "@/lib/auth/jwt";
import { getMaskedPhone, maskPhone } from "@/lib/profile/phone-status";
import { getPhoneFromMiniCode, WechatMiniPhoneError } from "@/lib/wechat/mini-phone";
import { requireAuth } from "../auth.js";

/** 登录态下的手机号发码/换绑/状态（平移自 app/api/me/phone/*）。挂 /api/me/phone。 */
export const phone = new Hono<{ Variables: { userId: string } }>();
phone.use("*", requireAuth);

phone.get("/", async (c) => {
  const masked = await getMaskedPhone(c.get("userId"));
  return c.json({ phone: masked });
});

const PhoneBody = z.object({ phone: z.string().regex(/^\+[1-9]\d{6,14}$/) });
const ChangeBody = z.object({
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/),
  code: z.string().regex(/^\d{6}$/),
});
const WechatPhoneBody = z.object({
  code: z.string().min(1),
});

phone.post("/verify", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = PhoneBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const result = await sendOtp(parsed.data.phone);
  if (!result.sent) {
    if (result.cooldownMs) return c.json({ error: "rate_limited", cooldownMs: result.cooldownMs }, 429);
    return c.json({ error: "sms_failed", reason: result.reason ?? "unknown" }, 502);
  }
  return c.json({ sent: true });
});

phone.post("/change", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = ChangeBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const { phone: phoneNum, code } = parsed.data;
  const result = await verifyOtp(phoneNum, code);
  if (!result.ok) return c.json({ error: "verify_failed", reason: result.reason }, 400);

  try {
    await bindPhone(c.get("userId"), phoneNum);
  } catch (e) {
    if (e instanceof PhoneAlreadyBoundError) return c.json({ error: "phone_already_bound" }, 409);
    throw e;
  }
  return c.json({ ok: true });
});

/** 小程序 getPhoneNumber：绑号或按手机号登录老账号（已绑过则合并微信并换 JWT） */
phone.post("/wechat", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = WechatPhoneBody.safeParse(json);
  if (!parsed.success) return c.json({ error: "validation", issues: parsed.error.issues }, 400);

  const currentUserId = c.get("userId");

  let phoneE164: string;
  try {
    const result = await getPhoneFromMiniCode(parsed.data.code);
    phoneE164 = result.phoneE164;
  } catch (e) {
    if (e instanceof WechatMiniPhoneError) {
      const status = e.errcode === 40029 ? 401 : e.errcode === 1400001 ? 402 : 502;
      return c.json(
        { error: "wechat_phone_failed", errcode: e.errcode, message: e.message },
        status,
      );
    }
    throw e;
  }

  const { userId, switchedAccount } = await wechatPhoneLoginOrBind(currentUserId, phoneE164);
  const jwt = switchedAccount
    ? signJwt({ sub: userId }, { expiresInSec: 30 * 24 * 60 * 60 })
    : undefined;

  return c.json({
    ok: true,
    phone: maskPhone(phoneE164),
    uid: userId,
    jwt,
    switchedAccount,
  });
});
