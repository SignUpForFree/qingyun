import { NextResponse } from "next/server";
import { z } from "zod";
import { code2Session, WechatMiniLoginError } from "@/lib/wechat/mini-program";
import { wechatMiniLogin } from "@/lib/wechat/mini-login";
import { signJwt } from "@/lib/auth/jwt";

/**
 * POST /api/auth/wechat-mini
 *
 * 小程序登录入口。请求体：
 *   { code: string, nickname?: string, avatarUrl?: string }
 *
 * 流程：
 *   1. code2Session → openid / session_key / unionid（公开平台合并 H5 账号关键字段）
 *   2. 优先按 unionid 找老账号（H5 用过的同一个微信用户）；其次按 openid
 *   3. 找到 → 老用户路径：刷新昵称 + last_synced_at
 *   4. 找不到 → 新用户路径：tx 内 users + wechat_bind + 默认 profiles
 *   5. 签 JWT 返 { uid, jwt, isNew }
 *
 * 客户端拿到 jwt 后，所有 wx.request 把 Authorization: Bearer <jwt> 带上
 *（proxy.ts 同时认 cookie 和 Bearer）。
 */
export const runtime = "nodejs";

const Body = z.object({
  code: z.string().min(1),
  nickname: z.string().max(64).optional(),
  avatarUrl: z.string().url().optional().or(z.literal("")),
});

export async function POST(req: Request): Promise<Response> {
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

  const { code, nickname, avatarUrl } = parsed.data;

  let session: Awaited<ReturnType<typeof code2Session>>;
  try {
    session = await code2Session(code);
  } catch (e) {
    if (e instanceof WechatMiniLoginError) {
      return NextResponse.json(
        {
          error: "wechat_login_failed",
          errcode: e.errcode,
          message: e.message,
        },
        { status: e.errcode === 40029 ? 401 : 502 },
      );
    }
    throw e;
  }

  const { userId, isNew } = await wechatMiniLogin(session, { nickname, avatarUrl });

  const jwt = signJwt({ sub: userId }, { expiresInSec: 30 * 24 * 60 * 60 });

  return NextResponse.json({
    uid: userId,
    jwt,
    isNew,
  });
}
