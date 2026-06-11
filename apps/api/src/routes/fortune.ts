import { Hono } from "hono";
import { fetchTodayFortune, NoDefaultProfileError } from "@/lib/fortune/fetch-today";
import { fetchWeeklyFortune } from "@/lib/fortune/fetch-weekly";
import { fetchMonthlyFortune } from "@/lib/fortune/fetch-monthly";
import {
  handleTodayRegenerate,
  handleWeeklyRegenerate,
  handleMonthlyRegenerate,
} from "@/lib/fortune/handlers/regenerate";
import { handleFortuneDetail } from "@/lib/fortune/handlers/detail";
import { ensureUserId } from "../auth.js";

/**
 * 运势读取端点（平移自 app/api/fortune/{today,weekly,monthly}）。
 * 均用 ensureUserId（匿名自动铸 cookie），无默认档 → 404 needs_profile。
 */
export const fortune = new Hono();

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

fortune.get("/today", (c) => {
  const date = c.req.query("date") ?? undefined;
  const userId = ensureUserId(c);
  try {
    const r = fetchTodayFortune({ userId, date });
    return c.json({
      cached: r.cached,
      date: r.date,
      overall: r.overall,
      scores: r.scores,
      attributes: r.attributes,
      one_liner: r.oneLiner,
      reading: r.reading,
      readingSource: r.readingSource,
    });
  } catch (e) {
    if (e instanceof NoDefaultProfileError) {
      return c.json({ error: "needs_profile", message: "请先建档" }, 404);
    }
    throw e;
  }
});

fortune.get("/weekly", (c) => {
  const anchorDate = c.req.query("date") ?? today();
  const userId = ensureUserId(c);
  try {
    const r = fetchWeeklyFortune({ userId, anchorDate });
    return c.json({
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
      return c.json({ error: "needs_profile", message: "请先建档" }, 404);
    }
    throw e;
  }
});

fortune.get("/monthly", (c) => {
  const anchorDate = c.req.query("date") ?? today();
  const userId = ensureUserId(c);
  try {
    const r = fetchMonthlyFortune({ userId, anchorDate });
    return c.json({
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
      return c.json({ error: "needs_profile", message: "请先建档" }, 404);
    }
    throw e;
  }
});

// 运势详情（日/周/月）— 复用 core handler（含默认档昵称/头像）
fortune.get("/detail", (c) => handleFortuneDetail(c.req.raw, ensureUserId(c)));

// ── reading SWR 升级（fallback → AI），核心逻辑复用 @qingyun/core handler ──
// ensureUserId(c) 铸/取 cookie；handler 返回标准 Response 直接透传。
fortune.post("/today/regenerate", (c) => handleTodayRegenerate(c.req.raw, ensureUserId(c)));
fortune.post("/weekly/regenerate", (c) => handleWeeklyRegenerate(c.req.raw, ensureUserId(c)));
fortune.post("/monthly/regenerate", (c) => handleMonthlyRegenerate(c.req.raw, ensureUserId(c)));
