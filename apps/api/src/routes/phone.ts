import { Hono } from "hono";
import { z } from "zod";
import { sendOtp, verifyOtp } from "@/lib/auth/phone-otp";
import { bindPhone, PhoneAlreadyBoundError } from "@/lib/auth/phone-bind";
import { getMaskedPhone } from "@/lib/profile/phone-status";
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
