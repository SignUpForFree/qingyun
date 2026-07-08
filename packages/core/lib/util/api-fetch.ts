"use client";

import { getMpJwt } from "@/lib/auth/mp-session";
import { openLoginModal } from "@/lib/auth/login-bus";

/**
 * apiFetch — 包装 fetch，401 自动弹登录窗
 *
 * 用法和 fetch 一致；遇到 401 时 dispatch login-open 事件，由 LoginSheet 监听弹窗。
 * 401 仍照常返回，让调用方决定是 retry 还是 toast。
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  const mpJwt = getMpJwt();
  if (mpJwt && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${mpJwt}`);
  }

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: init?.credentials ?? "include",
  });
  if (res.status === 401) {
    openLoginModal();
  }
  return res;
}

/**
 * ApiError — 携带 HTTP status 与已解析 body，供页面做分支
 * （如 404 needs_profile → 跳 onboarding，401 → 弹登录窗）。
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body?: unknown) {
    super(`HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function parseBody(res: Response): Promise<unknown> {
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    return res.json().catch(() => null);
  }
  return res.text().catch(() => null);
}

/** GET JSON；非 2xx 抛 ApiError。401 仍会触发 apiFetch 的登录窗。 */
export async function apiGet<T>(input: string): Promise<T> {
  const res = await apiFetch(input, { headers: { accept: "application/json" } });
  if (!res.ok) throw new ApiError(res.status, await parseBody(res));
  return (await res.json()) as T;
}

/** 发送 JSON（POST/PUT/PATCH/DELETE）；非 2xx 抛 ApiError。204 返回 null。 */
export async function apiSend<T>(
  input: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const res = await apiFetch(input, {
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, await parseBody(res));
  if (res.status === 204) return null as T;
  return (await res.json()) as T;
}
