"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { clearMpJwt, setMpJwt } from "@/lib/auth/mp-session";
import { forceMiniRelogin, isMiniProgramWebView } from "@/lib/auth/mp-webview";

function safePath(to: string): string {
  if (!to || to === "/") return "/";
  if (!to.startsWith("/") || to.startsWith("//")) return "/";
  return to;
}

function BridgeInner() {
  const params = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    const token = params.get("t");
    const target = safePath(params.get("to") || "/");

    if (!token) {
      setError("缺少登录凭证，请从小程序重新进入");
      return;
    }

    setMpJwt(token);

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/mini-bridge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ token }),
        });
        if (cancelled) return;
        if (res.status === 401) {
          // JWT 已失效（过期/被篡改）：不能带着坏 token 放行，否则目标页所有
          // 请求都会 401 又弹回登录，陷入死循环。清掉旧 token，小程序侧
          // reLaunch 回壳页重新走一次 wx.login。
          clearMpJwt();
          if (isMiniProgramWebView()) {
            forceMiniRelogin(target);
            return;
          }
          setError("登录已过期，请从小程序重新进入");
          return;
        }
        if (!res.ok) throw new Error("bridge_failed");
        window.location.replace(target);
      } catch {
        // 网络抖动 / Cookie 在 web-view 写不进去：sessionStorage JWT 仍可
        // 供 apiFetch 用 Bearer 兜底，先放行，别把用户卡在桥接页。
        if (!cancelled) window.location.replace(target);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params]);

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5f5f5] p-6">
        <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-neutral-600">{error}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f5f5]">
      <p className="text-sm text-neutral-500">正在进入福小运…</p>
    </main>
  );
}

export default function MiniProgramBridgePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f5f5f5]">
          <p className="text-sm text-neutral-500">加载中…</p>
        </main>
      }
    >
      <BridgeInner />
    </Suspense>
  );
}
