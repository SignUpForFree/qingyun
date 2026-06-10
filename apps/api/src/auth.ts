import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { extractBearer, JwtError, verifyJwt } from "@/lib/auth/jwt";
import { SESSION_COOKIE_KEY } from "@/lib/auth/cookie-keys";
import { shouldSecureCookie } from "@/lib/auth/cookie-flags";

/**
 * 双通道鉴权（与单体 lib/auth/session.ts 等价，复用 @qingyun/core 的 jwt / cookie 逻辑）：
 *   - 浏览器 / H5：qy_uid Cookie（同域反代后由 Caddy 透传）
 *   - 小程序：Authorization: Bearer <HS256 JWT>
 *
 * 单体里 jwt/cookie 都是纯 node 模块（server-only 在 node 下是 no-op），这里直接 import
 * 避免实现漂移；HTTP 边缘（cookie 读写、401）才是后端各自的事。
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** 解析当前请求的 userId（cookie 优先，其次 Bearer JWT），未登录返回 null */
export function resolveUserId(c: Context): string | null {
  const fromCookie = getCookie(c, SESSION_COOKIE_KEY);
  if (fromCookie) return fromCookie;
  const token = extractBearer(c.req.header("authorization"));
  if (!token) return null;
  try {
    return verifyJwt(token).sub;
  } catch (e) {
    if (e instanceof JwtError) return null;
    return null;
  }
}

/**
 * 等价单体 ensureUserId：解析现有会话；没有则铸一个匿名 uid 并写 qy_uid cookie。
 * 生产态不落库（与单体一致，匿名用户没有 default profile，业务侧自行返回 needs_profile）。
 */
export function ensureUserId(c: Context): string {
  const existing = resolveUserId(c);
  if (existing) return existing;
  const fresh = crypto.randomUUID();
  setCookie(c, SESSION_COOKIE_KEY, fresh, {
    httpOnly: true,
    sameSite: "Lax",
    secure: shouldSecureCookie(),
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
  });
  return fresh;
}

/** 显式写 qy_uid 会话 cookie（登录成功后用，等价单体 setSessionCookie）。 */
export function setSession(c: Context, userId: string): void {
  setCookie(c, SESSION_COOKIE_KEY, userId, {
    httpOnly: true,
    sameSite: "Lax",
    secure: shouldSecureCookie(),
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
  });
}

/** 强制登录 middleware：未登录 → 401 JSON。把 userId 存入 c.set("userId") */
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const userId = resolveUserId(c);
  if (!userId) return c.json({ error: "未登录" }, 401);
  c.set("userId", userId);
  await next();
};

export { SESSION_COOKIE_KEY };
