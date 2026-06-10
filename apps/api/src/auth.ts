import { createHmac, timingSafeEqual } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";

/**
 * 双通道鉴权 middleware（与单体 lib/auth/session.ts + lib/auth/jwt.ts 等价）：
 *   - 浏览器 / H5：qy_uid Cookie（同域反代后由 Caddy 透传）
 *   - 小程序：Authorization: Bearer <HS256 JWT>
 *
 * Edge 不能验签，这里在 Node runtime 真验。挂到需要登录的路由组。
 */

const SESSION_COOKIE_KEY = "qy_uid";
const ALG = "HS256";

class JwtError extends Error {}

function getSecret(): Buffer {
  const s = process.env.SESSION_SECRET ?? "";
  if (!s) throw new JwtError("SESSION_SECRET missing");
  return Buffer.from(s);
}

function base64UrlDecode(s: string): Buffer {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4 !== 0) s += "=";
  return Buffer.from(s, "base64");
}

export function verifyJwtSub(token: string): string {
  const parts = token.split(".");
  if (parts.length !== 3) throw new JwtError("malformed token");
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString("utf8")) as { alg?: string };
  if (header.alg !== ALG) throw new JwtError(`unsupported alg: ${header.alg}`);
  const expected = createHmac("sha256", getSecret()).update(`${headerB64}.${payloadB64}`).digest();
  const actual = base64UrlDecode(sigB64);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new JwtError("bad signature");
  }
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8")) as {
    sub?: string;
    exp?: number;
  };
  if (typeof payload.sub !== "string" || !payload.sub) throw new JwtError("missing sub");
  if (payload.exp && Math.floor(Date.now() / 1000) >= payload.exp) throw new JwtError("expired");
  return payload.sub;
}

function parseCookie(header: string | undefined, key: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === key) return decodeURIComponent(v.join("="));
  }
  return null;
}

function extractBearer(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = value.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** 解析当前请求的 userId（cookie 优先，其次 Bearer JWT），未登录返回 null */
export function resolveUserId(c: Context): string | null {
  const fromCookie = parseCookie(c.req.header("cookie"), SESSION_COOKIE_KEY);
  if (fromCookie) return fromCookie;
  const token = extractBearer(c.req.header("authorization"));
  if (!token) return null;
  try {
    return verifyJwtSub(token);
  } catch {
    return null;
  }
}

/** 强制登录 middleware：未登录 → 401 JSON。把 userId 存入 c.set("userId") */
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const userId = resolveUserId(c);
  if (!userId) return c.json({ error: "未登录" }, 401);
  c.set("userId", userId);
  await next();
};
