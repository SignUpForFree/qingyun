import "server-only";
import { listProfiles } from "@/lib/profile/repository";
import { profileToOnboardingForm } from "@/lib/profile/to-onboarding-form";
import type { OnboardingForm } from "@/app/onboarding/_components/schema";

/**
 * GET /api/me/profiles/form?id=<id>
 *
 * 平移自 /me/edit、/me/profiles/[id]/edit、/profile/[id]/edit 的 RSC 直读：
 * 服务端把 profile 行转成 onboarding 表单形态返回，前端 OnboardingClient 直接预填。
 * （profileToOnboardingForm 依赖 server-only 的 region 数据，不能在浏览器跑）
 *
 *   - 不传 id → 默认档；无默认档 → 404 needs_profile（/me/edit 跳 onboarding）
 *   - 传 id   → 该档；越权/不存在 → 404 not_found（编辑页 notFound）
 */

export interface ProfileOnboardingFormResponse {
  form: Partial<OnboardingForm>;
  profileId: string;
  avatarUrl: string | null;
}

export async function handleProfileOnboardingForm(
  req: Request,
  userId: string,
): Promise<Response> {
  const id = new URL(req.url).searchParams.get("id");
  const list = await listProfiles(userId);
  const target =
    id && id !== "default"
      ? list.find((p) => p.id === id)
      : list.find((p) => p.is_default);

  if (!target) {
    return Response.json(
      id && id !== "default"
        ? { error: "not_found" }
        : { error: "needs_profile" },
      { status: 404 },
    );
  }

  const body: ProfileOnboardingFormResponse = {
    form: profileToOnboardingForm(target),
    profileId: target.id,
    avatarUrl: target.avatar_url,
  };
  return Response.json(body);
}
