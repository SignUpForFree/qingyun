import { NextResponse } from "next/server";
import { requireUserId, UnauthenticatedError } from "@/lib/auth/session";
import { getMaskedPhone } from "@/lib/profile/phone-status";

export const runtime = "nodejs";

/**
 * GET /api/me/phone — 当前用户脱敏手机号（/me/settings、/me/phone 客户端拉取）
 */
export async function GET(): Promise<Response> {
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (e) {
    if (e instanceof UnauthenticatedError) {
      return new NextResponse("unauthorized", { status: 401 });
    }
    throw e;
  }
  const phone = await getMaskedPhone(userId);
  return NextResponse.json({ phone });
}
