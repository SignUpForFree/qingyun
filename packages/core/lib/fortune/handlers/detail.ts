import "server-only";
import { listProfiles } from "@/lib/profile/repository";
import {
  fetchFortuneDetail,
  type FortuneDetailPayload,
} from "@/lib/fortune/fetch-fortune-detail";
import { parseFortuneScope } from "@/lib/fortune/fortune-scope";
import { NoDefaultProfileError } from "@/lib/fortune/fetch-today";

/**
 * GET /api/fortune/detail?date=YYYY-MM-DD&scope=day|week|month
 *
 * 平移自 app/fortune/[date] 的 RSC 直读：返回运势详情 payload + 默认档昵称/头像，
 * 让前端单次请求就能渲染（含顶部 ProfileRow），供 Next 与独立后端共用。
 *
 * 缺默认 profile → 404 needs_profile，前端跳 /onboarding。
 */

export interface FortuneDetailResponse extends FortuneDetailPayload {
  nickname: string;
  avatarUrl: string | null;
}

export async function handleFortuneDetail(
  req: Request,
  userId: string,
): Promise<Response> {
  const url = new URL(req.url);
  const date = url.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "invalid_date" }, { status: 400 });
  }
  const scope = parseFortuneScope(url.searchParams.get("scope") ?? undefined);

  const list = await listProfiles(userId);
  const def = list.find((p) => p.is_default);
  if (!def) {
    return Response.json(
      { error: "needs_profile", message: "请先建档" },
      { status: 404 },
    );
  }

  try {
    const payload = fetchFortuneDetail({ userId, date, scope });
    const body: FortuneDetailResponse = {
      ...payload,
      nickname: def.nickname,
      avatarUrl: def.avatar_url,
    };
    return Response.json(body);
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return Response.json(
        { error: "needs_profile", message: "请先建档" },
        { status: 404 },
      );
    }
    throw e;
  }
}
