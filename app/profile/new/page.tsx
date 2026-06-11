import { OnboardingClient } from "@/app/onboarding/_components/OnboardingClient";

/**
 * /profile/new — 首页独立入口新建档案（保存后回 /profile 列表）
 *
 * 无需服务端鉴权/直读：OnboardingClient 提交时走 POST /api/me/profiles，
 * 未登录由 apiFetch 401 弹登录窗。
 */
export default function HomeNewProfilePage() {
  return (
    <OnboardingClient
      createMode
      redirectTo="/profile"
      successMessage="档案已新建"
    />
  );
}
