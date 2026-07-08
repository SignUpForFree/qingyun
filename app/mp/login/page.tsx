"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MiniProgramLoginPanel } from "@/components/auth/MiniProgramLoginPanel";
import { PhoneLoginForm } from "@/components/auth/PhoneLoginForm";
import { isMiniProgramWebView } from "@/lib/auth/mp-webview";

/**
 * 小程序 web-view 专用登录页（H5 内展示微信授权按钮）。
 * 点击授权仍会短暂跳转原生页调 getPhoneNumber，完成后回到 H5。
 */
export default function MpLoginPage() {
  const router = useRouter();
  const [inMp, setInMp] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    setInMp(isMiniProgramWebView());
  }, []);

  if (inMp === null) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-[var(--color-ink-mist)]">
        加载中…
      </div>
    );
  }

  if (!inMp) {
    return (
      <div className="flex flex-1 flex-col px-6 pb-safe-bottom pt-[max(5rem,env(safe-area-inset-top))]">
        <header className="mb-8 text-center">
          <h1 className="font-[family-name:var(--font-serif)] text-[28px] font-bold text-[var(--color-ink-plum)]">
            登录
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-mist)]">浏览器请使用短信验证码</p>
        </header>
        <PhoneLoginForm
          layout="fullscreen"
          onSuccess={({ isNew }) => {
            router.replace(isNew ? "/onboarding" : "/");
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="relative flex min-h-[100dvh] flex-col overflow-hidden"
      data-testid="mp-login-page"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `
            radial-gradient(ellipse 80% 50% at 50% -10%, rgba(201, 161, 217, 0.35), transparent 55%),
            radial-gradient(ellipse 60% 40% at 100% 100%, rgba(240, 184, 200, 0.2), transparent 50%),
            linear-gradient(180deg, #fefdfe 0%, #faf5fb 45%, #f5f0fa 100%)
          `,
        }}
      />
      <div className="relative flex flex-1 flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(5.5rem,env(safe-area-inset-top))]">
        <header className="mb-10 shrink-0 text-center">
          <p className="text-[11px] tracking-[0.35em] text-[var(--color-ink-fade)]">FUXIAOYUN</p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-[36px] font-bold leading-tight tracking-ritual text-[var(--color-ink-plum)]">
            福小运
          </h1>
          <p className="mx-auto mt-3 max-w-[20rem] text-[15px] leading-relaxed text-[var(--color-ink-mist)]">
            授权微信手机号登录，已注册号码将自动进入原账号
          </p>
        </header>
        <MiniProgramLoginPanel layout="fullscreen" returnPath="/" />
      </div>
    </div>
  );
}
