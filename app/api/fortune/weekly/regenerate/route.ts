import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { ensureUserId } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { profiles, fortunesWeekly } from "@/lib/db/schema";
import { fetchWeeklyFortune } from "@/lib/fortune/fetch-weekly";
import { NoDefaultProfileError } from "@/lib/fortune/fetch-today";
import { buildPeriodReadingPrompt } from "@/lib/ai/prompts/fortune-reading";
import { chat } from "@/lib/ai/client";
import { finalizeAiText } from "@/lib/safety/stream-output";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import { buildChartV2 } from "@/lib/bazi/chart";
import { checkRateLimit } from "@/lib/ai/check-rate-limit";

/**
 * POST /api/fortune/weekly/regenerate — 把 weekly fallback reading 升级到 AI 个性化版
 *
 * 与 /api/fortune/today/regenerate 同模式（SWR），仅作用于 fortunes_weekly。
 * Body：{ anchorDate: YYYY-MM-DD }
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    json = {};
  }
  const parsed = Body.safeParse(json ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "validation" }, { status: 400 });
  }

  const userId = await ensureUserId();

  const limit = await checkRateLimit(userId, "chat");
  if (!limit.allowed) {
    return NextResponse.json(
      { regenerated: false, reason: "rate_limited" },
      { status: 429 },
    );
  }

  let fortune;
  try {
    fortune = fetchWeeklyFortune({ userId, anchorDate: parsed.data.anchorDate });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return NextResponse.json(
        { regenerated: false, reason: "no_profile" },
        { status: 404 },
      );
    }
    throw e;
  }

  if (fortune.readingSource === "ai") {
    return NextResponse.json({
      regenerated: false,
      reason: "already_ai",
      reading: fortune.reading,
    });
  }

  const db = getDb();
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, fortune.profileId), eq(profiles.user_id, userId)))
    .limit(1);

  if (!profile) {
    return NextResponse.json(
      { regenerated: false, reason: "no_profile" },
      { status: 404 },
    );
  }

  let dayMaster: string | undefined;
  let yongShen: string | undefined;
  try {
    const chart = buildChartV2(
      {
        birthTime: new Date(
          `${profile.birth_date}T${(profile.birth_time || "12:00").slice(0, 5)}:00+08:00`,
        ),
        longitude: 121.47,
        latitude: 31.23,
        gender: (profile.gender ?? "male") as "male" | "female",
        calendarType: profile.birth_calendar,
      },
      { centerYear: new Date().getUTCFullYear() },
    );
    dayMaster = chart.dayMaster;
    yongShen = chart.yongShen?.yongShen;
  } catch {
    /* 命盘失败不致命 */
  }

  const prompt = buildPeriodReadingPrompt({
    period: "week",
    anchorDate: fortune.weekStart,
    rangeHint: fortune.rangeHint,
    scores: fortune.scores,
    attributes: fortune.attributes,
    dayMaster,
    yongShen,
    oneLiner: fortune.oneLiner ?? undefined,
  });

  let aiText: string;
  try {
    const result = await chat({
      systemPrompt: prompt.systemPrompt,
      messages: [{ role: "user", content: prompt.userPrompt }],
      thinking: "disabled",
      meta: { conversationId: "fortune-reading-weekly", userId },
    });
    aiText = result.text;
  } catch {
    return NextResponse.json(
      { regenerated: false, reason: "ai_failed" },
      { status: 200 },
    );
  }

  const finalized = finalizeAiText(aiText, { scope: "core" });
  if (finalized.retracted) {
    return NextResponse.json(
      {
        regenerated: false,
        reason: "content_blocked",
        error: "这个话题暂时聊不了。如有困扰可以换个角度问问。",
        code: CONTENT_BLOCKED_CODE,
        retract: { scope: "assistant_turn" },
      },
      { status: 422 },
    );
  }
  const cleaned = (finalized.text ?? "").trim();

  const sectionMatches =
    cleaned.match(/【[爱情|财富|事业|学习|健康|人际|心情]+\s+\d+】/g) ?? [];
  if (sectionMatches.length < 5) {
    return NextResponse.json(
      { regenerated: false, reason: "ai_format_invalid" },
      { status: 200 },
    );
  }

  try {
    db.update(fortunesWeekly)
      .set({
        reading: cleaned,
        reading_source: "ai",
        generated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(fortunesWeekly.profile_id, fortune.profileId),
          eq(fortunesWeekly.week_start, fortune.weekStart),
        ),
      )
      .run();
  } catch (e) {
    console.error("[regenerate-weekly] update fortunes_weekly 失败", e);
    return NextResponse.json(
      { regenerated: false, reason: "db_update_failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    regenerated: true,
    reading: cleaned,
  });
}
