"use client";

import { notFound, useRouter } from "next/navigation";
import * as React from "react";
import { OnboardingClient } from "@/app/onboarding/_components/OnboardingClient";
import { LoginGate } from "@/components/auth/LoginGate";
import { useApi } from "@/components/data/PageData";
import type { ProfileOnboardingFormResponse } from "@/lib/profile/handlers/onboarding-form";

/**
 * 编辑档案客户端壳（前后端拆分：客户端 fetch 预填表单）。
 *
 * 复用 OnboardingClient 的 3 步 wizard，预填指定档案现有值。
 *   - id 省略 → 编辑默认档（/me/edit）；无默认档 → 跳 /onboarding
 *   - id 指定 → 编辑该档（profiles/[id]/edit）；越权/不存在 → notFound()
 */
export function EditProfileClient({
  id,
  redirectTo,
  missing,
}: {
  id?: string;
  redirectTo: string;
  missing: "onboarding" | "notFound";
}) {
  const router = useRouter();
  const path = id
    ? `/api/me/profiles/form?id=${encodeURIComponent(id)}`
    : "/api/me/profiles/form";
  const { data, error, loading } = useApi<ProfileOnboardingFormResponse>(path);

  React.useEffect(() => {
    if (error?.status === 404) {
      if (missing === "onboarding") router.replace("/onboarding");
      else notFound();
    }
  }, [error, missing, router]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-[var(--color-ink-mist)]">
        加载中…
      </div>
    );
  }
  if (error) {
    if (error.status === 401) return <LoginGate />;
    return null;
  }

  return (
    <OnboardingClient
      initial={data!.form}
      profileId={data!.profileId}
      avatarUrl={data!.avatarUrl}
      editing
      redirectTo={redirectTo}
      successMessage="档案已更新"
    />
  );
}
