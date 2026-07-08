"use client";

import { cn } from "@/lib/utils";
import {
  isMiniProgramWebView,
  miniProgramEnterHome,
  openMiniPhoneAuth,
} from "@/lib/auth/mp-webview";

interface MiniProgramLoginPanelProps {
  layout?: "compact" | "fullscreen";
  className?: string;
  /** 授权完成或跳过后回到的 H5 路径 */
  returnPath?: string;
}

/**
 * 小程序 web-view 内登录面板：H5 展示按钮，点击后跳原生页调 getPhoneNumber。
 */
export function MiniProgramLoginPanel({
  layout = "compact",
  className,
  returnPath = "/",
}: MiniProgramLoginPanelProps) {
  const isFullscreen = layout === "fullscreen";

  function handlePhoneLogin() {
    openMiniPhoneAuth({ mode: "login", path: returnPath });
  }

  function handleSkip() {
    if (isMiniProgramWebView()) {
      miniProgramEnterHome(returnPath);
    }
  }

  return (
    <div className={cn("space-y-4", className)} data-testid="mini-program-login-panel">
      <button
        type="button"
        onClick={handlePhoneLogin}
        className={cn(
          "w-full font-[family-name:var(--font-serif)] font-bold tracking-ritual text-white transition-all",
          "bg-gradient-to-r from-[#F0B8C8] to-[#C9A1D9] shadow-pill hover:opacity-90 active:scale-[0.99]",
          isFullscreen ? "h-14 rounded-full text-[16px]" : "h-12 rounded-[14px] text-[15px]",
        )}
        data-testid="login-wechat-phone"
      >
        微信授权手机号登录
      </button>

      <button
        type="button"
        onClick={handleSkip}
        className={cn(
          "w-full font-[family-name:var(--font-serif)] font-bold tracking-ritual transition-all",
          "border border-[var(--color-accent-lavender)]/50 bg-white text-[var(--color-ink-plum)]",
          "hover:bg-[var(--color-bg-paper)] active:scale-[0.99]",
          isFullscreen ? "h-14 rounded-full text-[16px]" : "h-12 rounded-[14px] text-[15px]",
        )}
        data-testid="login-wechat-skip"
      >
        暂不绑手机，直接进入
      </button>

      <p className="text-center text-xs leading-relaxed text-[var(--color-ink-ghost)]">
        小程序内使用微信手机号验证，暂不支持短信验证码
      </p>
    </div>
  );
}
