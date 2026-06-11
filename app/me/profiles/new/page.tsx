import { OnboardingClient } from "@/app/onboarding/_components/OnboardingClient";

/**
 * /me/profiles/new — 新建非默认档案（A3 多档案）
 *
 * OnboardingClient createMode，Step3 时 POST /api/me/profiles（is_default=false）。
 * 成功后跳 /me/profiles 列表。未登录由 apiFetch 401 弹登录窗。
 */
export default function NewProfilePage() {
  return (
    <OnboardingClient
      createMode
      redirectTo="/me/profiles"
      successMessage="档案已新建"
    />
  );
}
