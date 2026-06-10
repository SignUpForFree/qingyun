import { NextResponse } from "next/server";
import { ensureUserId } from "@/lib/auth/session";
import { fetchMonthlyFortune } from "@/lib/fortune/fetch-monthly";
import { NoDefaultProfileError } from "@/lib/fortune/fetch-today";

export const runtime = "nodejs";

/**
 * GET /api/fortune/monthly — 月运势读取端点（拆分/小程序补缺）
 *
 * Query: ?date=YYYY-MM-DD（锚点日，默认今天）
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const anchorDate = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  const userId = await ensureUserId();

  try {
    const r = fetchMonthlyFortune({ userId, anchorDate });
    return NextResponse.json({
      cached: r.cached,
      month: r.month,
      anchorDate: r.anchorDate,
      monthHint: r.monthHint,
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
