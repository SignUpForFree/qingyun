import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserId, UnauthenticatedError } from "@/lib/auth/session";
import { signJwt } from "@/lib/auth/jwt";
import { wechatPhoneLoginOrBind } from "@/lib/auth/wechat-phone-login";
import { maskPhone } from "@/lib/profile/phone-status";
import { getPhoneFromMiniCode, WechatMiniPhoneError } from "@/lib/wechat/mini-phone";

export const runtime = "nodejs";

const Body = z.object({
  code: z.string().min(1),
});

/**
 * POST /api/me/phone/wechat — 小程序 getPhoneNumber 绑号或按手机号登录
 */
export async function POST(req: Request): Promise<Response> {
  try {
    const currentUserId = await requireUserId();
    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    }
    const parsed = Body.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "validation", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    let phoneE164: string;
    try {
      const result = await getPhoneFromMiniCode(parsed.data.code);
      phoneE164 = result.phoneE164;
    } catch (e) {
      if (e instanceof WechatMiniPhoneError) {
        const status = e.errcode === 40029 ? 401 : e.errcode === 1400001 ? 402 : 502;
        return NextResponse.json(
          { error: "wechat_phone_failed", errcode: e.errcode, message: e.message },
          { status },
        );
      }
      throw e;
    }

    const { userId, switchedAccount } = await wechatPhoneLoginOrBind(
      currentUserId,
      phoneE164,
    );
    const jwt = switchedAccount
      ? signJwt({ sub: userId }, { expiresInSec: 30 * 24 * 60 * 60 })
      : undefined;

    return NextResponse.json({
      ok: true,
      phone: maskPhone(phoneE164),
      uid: userId,
      jwt,
      switchedAccount,
    });
  } catch (e) {
    if (e instanceof UnauthenticatedError) {
      return new NextResponse("unauthorized", { status: 401 });
    }
    throw e;
  }
}
