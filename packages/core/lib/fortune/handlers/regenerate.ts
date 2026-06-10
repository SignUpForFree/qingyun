import "server-only";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { profiles, fortunesDaily, fortunesWeekly, fortunesMonthly } from "@/lib/db/schema";
import { fetchTodayFortune, NoDefaultProfileError } from "@/lib/fortune/fetch-today";
import { fetchWeeklyFortune } from "@/lib/fortune/fetch-weekly";
import { fetchMonthlyFortune } from "@/lib/fortune/fetch-monthly";
import {
  buildFortuneReadingPrompt,
  buildPeriodReadingPrompt,
} from "@/lib/ai/prompts/fortune-reading";
import { chat } from "@/lib/ai/client";
import { finalizeAiText } from "@/lib/safety/stream-output";
import { sanitizeAiOutput } from "@/lib/ai/output-sanitizer";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import { buildChartV2 } from "@/lib/bazi/chart";
import { getDayPillar } from "@/lib/bazi/today";
import { checkRateLimit } from "@/lib/ai/check-rate-limit";

/**
 * fortune reading SWR 升级（fallback → AI 个性化）核心逻辑，供 Next 与独立后端共用。
 * userId 由各框架解析后传入。详见 docs/superpowers/specs/2026-05-04-fortune-reading-ai-mcp.md
 *
 * 三端点（today / weekly / monthly）同模式：校验 → 限流 → fetch → 已 ai 则跳过 →
 * 拿 profile 日主/用神 → AI → 合规 + 7 段校验 → UPDATE reading + reading_source=ai。
 */

function json(body: unknown, status?: number): Response {
  return status ? Response.json(body, { status }) : Response.json(body);
}

/** 取 profile 的日主 / 用神（排盘失败不致命，AI 仍能用 score+attrs 生成）。 */
function chartHints(profile: {
  birth_date: string;
  birth_time: string | null;
  gender: string | null;
  birth_calendar: "solar" | "lunar";
}): { dayMaster?: string; yongShen?: string } {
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
    return { dayMaster: chart.dayMaster, yongShen: chart.yongShen?.yongShen };
  } catch {
    return {};
  }
}

/** AI 输出像 7 段格式（含 5+【维度 NN】片段才算合格），否则保留 fallback。 */
function sectionsOk(cleaned: string): boolean {
  const matches = cleaned.match(/【[爱情|财富|事业|学习|健康|人际|心情]+\s+\d+】/g) ?? [];
  return matches.length >= 5;
}

const contentBlockedBody = {
  regenerated: false,
  reason: "content_blocked",
  error: "这个话题暂时聊不了。如有困扰可以换个角度问问。",
  code: CONTENT_BLOCKED_CODE,
  retract: { scope: "assistant_turn" },
};

const TodayBody = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const PeriodBody = z.object({
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function handleTodayRegenerate(req: Request, userId: string): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = {};
  }
  const parsed = TodayBody.safeParse(raw ?? {});
  if (!parsed.success) return json({ error: "validation" }, 400);

  const limit = await checkRateLimit(userId, "chat");
  if (!limit.allowed) return json({ regenerated: false, reason: "rate_limited" }, 429);

  let fortune;
  try {
    fortune = fetchTodayFortune({ userId, date: parsed.data.date });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return json({ regenerated: false, reason: "no_profile" }, 404);
    }
    throw e;
  }

  if (fortune.readingSource === "ai") {
    return json({ regenerated: false, reason: "already_ai", reading: fortune.reading });
  }

  const db = getDb();
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, fortune.profileId), eq(profiles.user_id, userId)))
    .limit(1);
  if (!profile) return json({ regenerated: false, reason: "no_profile" }, 404);

  const { dayMaster, yongShen } = chartHints(profile);

  const today = getDayPillar(new Date(`${fortune.date}T12:00:00+08:00`));
  const prompt = buildFortuneReadingPrompt({
    date: fortune.date,
    dayPillar: { gan: today.gan, zhi: today.zhi },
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
      meta: { conversationId: "fortune-reading", userId },
    });
    aiText = result.text;
  } catch (e) {
    if (process.env.NODE_ENV !== "production") console.error("[regenerate] AI chat 失败", e);
    return json({ regenerated: false, reason: "ai_failed" }, 200);
  }

  const finalized = finalizeAiText(aiText, { scope: "core" });
  if (finalized.retracted) return json(contentBlockedBody, 422);
  const cleaned = (finalized.text ?? "").trim();

  if (!sectionsOk(cleaned)) {
    return json({ regenerated: false, reason: "ai_format_invalid" }, 200);
  }

  try {
    db.update(fortunesDaily)
      .set({ reading: cleaned, reading_source: "ai", generated_at: sql`CURRENT_TIMESTAMP` })
      .where(
        and(eq(fortunesDaily.profile_id, fortune.profileId), eq(fortunesDaily.date, fortune.date)),
      )
      .run();
  } catch (e) {
    console.error("[regenerate] update fortunes_daily 失败", e);
    return json({ regenerated: false, reason: "db_update_failed" }, 500);
  }

  const toneSanitized = sanitizeAiOutput(cleaned, "core");
  return json({
    regenerated: true,
    reading: cleaned,
    sanitized: { hitCount: toneSanitized.hitCount, hitWords: toneSanitized.hitWords },
  });
}

export async function handleWeeklyRegenerate(req: Request, userId: string): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = {};
  }
  const parsed = PeriodBody.safeParse(raw ?? {});
  if (!parsed.success) return json({ error: "validation" }, 400);

  const limit = await checkRateLimit(userId, "chat");
  if (!limit.allowed) return json({ regenerated: false, reason: "rate_limited" }, 429);

  let fortune;
  try {
    fortune = fetchWeeklyFortune({ userId, anchorDate: parsed.data.anchorDate });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return json({ regenerated: false, reason: "no_profile" }, 404);
    }
    throw e;
  }

  if (fortune.readingSource === "ai") {
    return json({ regenerated: false, reason: "already_ai", reading: fortune.reading });
  }

  const db = getDb();
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, fortune.profileId), eq(profiles.user_id, userId)))
    .limit(1);
  if (!profile) return json({ regenerated: false, reason: "no_profile" }, 404);

  const { dayMaster, yongShen } = chartHints(profile);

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
    return json({ regenerated: false, reason: "ai_failed" }, 200);
  }

  const finalized = finalizeAiText(aiText, { scope: "core" });
  if (finalized.retracted) return json(contentBlockedBody, 422);
  const cleaned = (finalized.text ?? "").trim();

  if (!sectionsOk(cleaned)) {
    return json({ regenerated: false, reason: "ai_format_invalid" }, 200);
  }

  try {
    db.update(fortunesWeekly)
      .set({ reading: cleaned, reading_source: "ai", generated_at: sql`CURRENT_TIMESTAMP` })
      .where(
        and(
          eq(fortunesWeekly.profile_id, fortune.profileId),
          eq(fortunesWeekly.week_start, fortune.weekStart),
        ),
      )
      .run();
  } catch (e) {
    console.error("[regenerate-weekly] update fortunes_weekly 失败", e);
    return json({ regenerated: false, reason: "db_update_failed" }, 500);
  }

  return json({ regenerated: true, reading: cleaned });
}

export async function handleMonthlyRegenerate(req: Request, userId: string): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = {};
  }
  const parsed = PeriodBody.safeParse(raw ?? {});
  if (!parsed.success) return json({ error: "validation" }, 400);

  const limit = await checkRateLimit(userId, "chat");
  if (!limit.allowed) return json({ regenerated: false, reason: "rate_limited" }, 429);

  let fortune;
  try {
    fortune = fetchMonthlyFortune({ userId, anchorDate: parsed.data.anchorDate });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return json({ regenerated: false, reason: "no_profile" }, 404);
    }
    throw e;
  }

  if (fortune.readingSource === "ai") {
    return json({ regenerated: false, reason: "already_ai", reading: fortune.reading });
  }

  const db = getDb();
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, fortune.profileId), eq(profiles.user_id, userId)))
    .limit(1);
  if (!profile) return json({ regenerated: false, reason: "no_profile" }, 404);

  const { dayMaster, yongShen } = chartHints(profile);

  const prompt = buildPeriodReadingPrompt({
    period: "month",
    anchorDate: `${fortune.month}-01`,
    rangeHint: fortune.monthHint,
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
      meta: { conversationId: "fortune-reading-monthly", userId },
    });
    aiText = result.text;
  } catch {
    return json({ regenerated: false, reason: "ai_failed" }, 200);
  }

  const finalized = finalizeAiText(aiText, { scope: "core" });
  if (finalized.retracted) return json(contentBlockedBody, 422);
  const cleaned = (finalized.text ?? "").trim();

  if (!sectionsOk(cleaned)) {
    return json({ regenerated: false, reason: "ai_format_invalid" }, 200);
  }

  try {
    db.update(fortunesMonthly)
      .set({ reading: cleaned, reading_source: "ai", generated_at: sql`CURRENT_TIMESTAMP` })
      .where(
        and(
          eq(fortunesMonthly.profile_id, fortune.profileId),
          eq(fortunesMonthly.month, fortune.month),
        ),
      )
      .run();
  } catch (e) {
    console.error("[regenerate-monthly] update fortunes_monthly 失败", e);
    return json({ regenerated: false, reason: "db_update_failed" }, 500);
  }

  return json({ regenerated: true, reading: cleaned });
}
