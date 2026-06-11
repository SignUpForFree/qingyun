"use client";

import * as React from "react";
import { OnboardingClient } from "./_components/OnboardingClient";

/**
 * Onboarding 入口（前后端拆分：客户端 fetch，web 不直写 DB）
 *
 * 首次登录引导。OAuth/手机号登录首访已建占位默认档；本页让用户用真实信息覆盖占位，
 * 提交时走 PUT /api/me/profiles/[defaultId]。
 *
 * 兜底：进页面时若已有 cookie 就 POST /api/me/ensure-profile 幂等补占位档
 * （历史上有些登录路径会让 db 里没有任何 profile，Step3 GET list 找不到 default 报错）。
 * 用裸 fetch + 吞错：匿名（无 cookie 401）不弹登录窗，提交时再走登录。
 */
export default function OnboardingPage() {
  React.useEffect(() => {
    fetch("/api/me/ensure-profile", { method: "POST", credentials: "include" }).catch(
      () => {},
    );
  }, []);
  return <OnboardingClient />;
}
