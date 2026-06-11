import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth/session";
import { ensureUserWithPlaceholderProfile } from "@/lib/auth/ensure-placeholder-profile";

export const runtime = "nodejs";

/**
 * POST /api/me/ensure-profile — 幂等保证 user + 默认占位档存在（去 RSC 直写）
 *
 * 平移自 onboarding 页的 server 端兜底：进 onboarding 时若已有 cookie 就补占位档，
 * 避免 Step3 PUT 找不到默认档。未登录则 no-op（匿名用户提交时再走登录窗）。
 */
export async function POST(): Promise<Response> {
  const userId = await getCurrentUserId();
  if (userId) {
    try {
      ensureUserWithPlaceholderProfile(userId);
    } catch (e) {
      console.error("[ensure-profile] failed", e);
    }
  }
  return NextResponse.json({ ok: true });
}
