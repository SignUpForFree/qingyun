"use client";

import { clearMpJwt } from "@/lib/auth/mp-session";
import { isMiniProgramWebView } from "@/lib/auth/mp-webview";

function miniProgramBridge(): { reLaunch: (opts: { url: string }) => void } | null {
  if (typeof window === "undefined") return null;
  const wxObj = (window as Window & {
    wx?: { miniProgram?: { reLaunch: (opts: { url: string }) => void } };
  }).wx;
  return wxObj?.miniProgram ?? null;
}

/** H5 设置页退出：回 H5 登录页 /mp/login（不再停原生壳登录页） */
export async function logoutFromApp(): Promise<void> {
  clearMpJwt();

  if (isMiniProgramWebView()) {
    const mp = miniProgramBridge();
    const path = encodeURIComponent("/mp/login");
    mp?.reLaunch({ url: `/pages/web/index?path=${path}&from=logout` });
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      /* 已在登录页，忽略 */
    }
    return;
  }

  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  } catch {
    /* 仍继续本地退出 */
  }
  window.location.href = "/";
}
