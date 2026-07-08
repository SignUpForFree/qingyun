import { NextResponse } from "next/server";
import { JwtError, verifyJwt } from "@/lib/auth/jwt";
import { setSessionCookie } from "@/lib/auth/session";

export const runtime = "nodejs";

/**
 * POST /api/auth/mini-bridge
 *
 * 小程序 web-view 打开 H5 前，用 JWT 换取 qy_uid Cookie，
 * 使 H5 页面与浏览器登录态一致（apiFetch / RSC 走 cookie）。
 */
export async function POST(req: Request): Promise<NextResponse> {
  let body: { token?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json({ error: "missing_token" }, { status: 400 });
  }

  try {
    const payload = verifyJwt(token);
    const res = NextResponse.json({ ok: true, uid: payload.sub });
    setSessionCookie(res, payload.sub);
    return res;
  } catch (e) {
    if (e instanceof JwtError) {
      return NextResponse.json({ error: "invalid_token" }, { status: 401 });
    }
    throw e;
  }
}
