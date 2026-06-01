"use client";

import { cn } from "@/lib/utils";
import { wuxingOf } from "@/lib/bazi/stems-branches";
import type { BaziPillars, BaziTenGods } from "@/types/domain";
import type { Wuxing, Stem, Branch } from "@/lib/bazi/stems-branches";

const WUXING_TONE: Record<Wuxing, { color: string; bgGlow: string }> = {
  金: { color: "var(--color-wuxing-metal)", bgGlow: "rgba(232,212,232,0.55)" },
  木: { color: "var(--color-wuxing-wood)", bgGlow: "rgba(191,217,194,0.55)" },
  水: { color: "var(--color-wuxing-water)", bgGlow: "rgba(164,184,232,0.55)" },
  火: { color: "var(--color-wuxing-fire)", bgGlow: "rgba(240,184,200,0.55)" },
  土: { color: "var(--color-wuxing-earth)", bgGlow: "rgba(232,201,164,0.55)" },
};

export interface BaziChartPanelProps {
  chart: {
    pillars: BaziPillars;
    fiveElements: Record<Wuxing, number>;
    dayMaster: string;
    tenGods: BaziTenGods;
    favorableGods?: ReadonlyArray<Wuxing>;
    currentLuck: string;
  };
  focus: string;
  ownerLabel?: string;
  birthSummary?: string;
  className?: string;
}

/** 八字可视化命盘（四柱 + 五行条 + 日主喜用） */
export function BaziChartPanel({
  chart,
  focus,
  ownerLabel = "命 主",
  birthSummary,
  className,
}: BaziChartPanelProps) {
  const order: Wuxing[] = ["金", "木", "水", "火", "土"];
  const totalElements = order.reduce((s, w) => s + (chart.fiveElements[w] ?? 0), 0) || 1;
  const dayMasterWx = wuxingOf(chart.dayMaster as Stem);

  return (
    <section
      className={cn("space-y-3 rounded-[12px] border border-[var(--color-accent-lavender)]/25 bg-white/35 p-3", className)}
      data-testid="bazi-chart-panel"
    >
      <header className="space-y-0.5 text-center">
        <p className="font-[family-name:var(--font-serif)] text-[12px] tracking-ritual2 text-[var(--color-ink-plum)]">
          命 盘
        </p>
        <p className="text-[10px] tracking-ritual text-[var(--color-accent-plum)]">
          八字 · {focus}
        </p>
        {(ownerLabel || birthSummary) && (
          <p className="text-[10px] text-[var(--color-ink-fade)]">
            {ownerLabel ?? "命 主"}
            {birthSummary ? ` · ${birthSummary}` : ""}
          </p>
        )}
      </header>

      <div className="grid grid-cols-4 gap-2" data-testid="bazi-pillars">
        {(["year", "month", "day", "hour"] as const).map((k) => {
          const p = chart.pillars[k];
          if (!p) return null;
          const stemWx = wuxingOf(p.gan as Stem);
          const branchWx = wuxingOf(p.zhi as Branch);
          const isDay = k === "day";
          const tenGodLabel = isDay
            ? "日 主"
            : k === "year"
              ? chart.tenGods?.year ?? ""
              : k === "month"
                ? chart.tenGods?.month ?? ""
                : chart.tenGods?.hour ?? "";
          const labelMap = { year: "年 柱", month: "月 柱", day: "日 柱", hour: "时 柱" };
          return (
            <div
              key={k}
              className={cn(
                "relative overflow-hidden rounded-[12px] border px-1 py-2 text-center",
                isDay
                  ? "border-[var(--color-accent-plum)]/40 bg-white/60"
                  : "border-[var(--color-accent-lavender)]/30 bg-white/30",
              )}
              data-testid={`bazi-pillar-${k}`}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(circle at center, ${WUXING_TONE[stemWx].bgGlow} 0%, transparent 65%)`,
                  opacity: 0.7,
                  filter: "blur(2px)",
                }}
              />
              <p className="relative text-[10px] tracking-ritual2 text-[var(--color-accent-lavender)]">
                {labelMap[k]}
              </p>
              <p
                className="relative font-[family-name:var(--font-serif)] text-[24px] leading-tight"
                style={{ color: WUXING_TONE[stemWx].color }}
              >
                {p.gan}
              </p>
              <p
                className="relative font-[family-name:var(--font-serif)] text-[20px] leading-tight"
                style={{ color: WUXING_TONE[branchWx].color }}
              >
                {p.zhi}
              </p>
              <p className="relative mt-0.5 text-[9px] tracking-ritual2 text-[var(--color-ink-fade)]">
                {tenGodLabel}
              </p>
            </div>
          );
        })}
      </div>

      <div className="space-y-1.5" data-testid="bazi-fiveelements">
        <div className="flex h-2 overflow-hidden rounded-full bg-white/40">
          {order.map((w) => {
            const c = chart.fiveElements[w] ?? 0;
            if (c === 0) return null;
            return (
              <span
                key={w}
                aria-hidden
                style={{
                  width: `${(c / totalElements) * 100}%`,
                  background: WUXING_TONE[w].color,
                  opacity: 0.85,
                }}
              />
            );
          })}
        </div>
        <div className="flex justify-between text-[10px] font-[family-name:var(--font-serif)]">
          {order.map((w) => (
            <span
              key={w}
              className="flex flex-col items-center gap-0.5"
              style={{ color: WUXING_TONE[w].color }}
            >
              <span>{w}</span>
              <span className="num-mono text-[9px] text-[var(--color-ink-fade)]">
                {chart.fiveElements[w] ?? 0}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-[10px] bg-[var(--color-accent-lavender)]/15 px-3 py-2 text-center">
        <p className="font-[family-name:var(--font-serif)] text-[12px] tracking-ritual text-[var(--color-ink-plum)]">
          日 主：
          <span className="text-[var(--color-accent-plum)]">
            {chart.dayMaster} {dayMasterWx}
          </span>
          {chart.favorableGods && chart.favorableGods.length > 0 ? (
            <>
              {" · "}
              喜 用 神：
              <span className="text-[var(--color-accent-plum)]">
                {chart.favorableGods.join("、")}
              </span>
            </>
          ) : (
            <>
              {" · "}
              当 前 大 运：
              <span className="text-[var(--color-accent-plum)]">{chart.currentLuck}</span>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
