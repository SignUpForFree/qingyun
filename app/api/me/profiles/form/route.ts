import { NextResponse } from "next/server";
import { requireUserId, UnauthenticatedError } from "@/lib/auth/session";
import { handleProfileOnboardingForm } from "@/lib/profile/handlers/onboarding-form";

export const runtime = "nodejs";

/**
 * GET /api/me/profiles/form?id=<id> — 编辑档案预填表单（去 RSC 直读）
 * 逻辑全部在 @/lib/profile/handlers/onboarding-form，供 Next 与独立后端共用。
 */
export async function GET(req: Request): Promise<Response> {
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (e) {
    if (e instanceof UnauthenticatedError) {
      return new NextResponse("unauthorized", { status: 401 });
    }
    throw e;
  }
  return handleProfileOnboardingForm(req, userId);
}
