"use client";

/**
 * 登录弹窗事件总线（client-only）
 *
 * 小程序 web-view 内跳转 H5 登录页 /mp/login，不弹短信 Sheet。
 */

import { isMiniProgramWebView, openMiniH5Login } from "./mp-webview";

const EVENT_OPEN = "occult:login-open";

export function openLoginModal(): void {
  if (typeof window === "undefined") return;
  if (isMiniProgramWebView()) {
    openMiniH5Login();
    return;
  }
  window.dispatchEvent(new CustomEvent(EVENT_OPEN));
}

export function onLoginModalOpen(handler: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT_OPEN, handler);
  return () => window.removeEventListener(EVENT_OPEN, handler);
}
