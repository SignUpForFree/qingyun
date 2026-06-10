import { NextResponse } from "next/server";
import { ensureUserId } from "@/lib/auth/session";
import { fetchWeeklyFortune } from "@/lib/fortune/fetch-weekly";
import { NoDefaultProfileError } from "@/lib/fortune/fetch-today";

export const runtime = "nodejs";

/**
 * GET /api/fortune/weekly — 周运势读取端点（拆分/小程序补缺）
 *
 * 此前周运势只能由 H5 RSC 直读 lib，无独立 GET。小程序需要这个 JSON 端点。
 * Query: ?date=YYYY-MM-DD（锚点日，默认今天）
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const anchorDate = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  const userId = await ensureUserId();

  try {
    const r = fetchWeeklyFortune({ userId, anchorDate });
    return NextResponse.json({
      cached: r.cached,
      weekStart: r.weekStart,
      anchorDate: r.anchorDate,
      rangeHint: r.rangeHint,
      overall: r.overall,
      scores: r.scores,
      attributes: r.attributes,
      one_liner: r.oneLiner,
      reading: r.reading,
      readingSource: r.readingSource,
    });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return NextResponse.json({ error: "needs_profile", message: "请先建档" }, { status: 404 });
    }
    throw e;
  }
}
