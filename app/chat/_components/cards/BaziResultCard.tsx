"use client";

import { DivinationReadingSection } from "@/components/divination/DivinationReadingSection";
import { GlassCard } from "@/components/su";
import { cn } from "@/lib/utils";
import type { BaziDayunRowMeta } from "@/lib/bazi/bazi-dayun-slot";
import type { BaziPillars, BaziTenGods } from "@/types/domain";
import type { Wuxing } from "@/lib/bazi/stems-branches";
import { BaziStructuredReport, getBaziReportCopyText } from "./BaziStructuredReport";

interface BaziChartView {
  pillars: BaziPillars;
  fiveElements: Record<Wuxing, number>;
  dayMaster: string;
  tenGods: BaziTenGods;
  currentLuck: string;
  currentDayunPillar?: string;
  dayunWithFortune?: readonly BaziDayunRowMeta[];
  favorableGods?: ReadonlyArray<Wuxing>;
}

interface BaziResultCardProps {
  chart: BaziChartView;
  focus: string;
  aiText: string;
  readingStreaming?: boolean;
  ownerLabel?: string;
  birthSummary?: string;
  onExplain?: () => void;
  className?: string;
}

/**
 * 八字排盘结果卡：解读正文在「第二部分」嵌入可视化八字命盘，取代 AI 四柱管道表。
 */
export function BaziResultCard({
  chart,
  focus,
  aiText,
  readingStreaming = false,
  ownerLabel = "命 主",
  birthSummary,
  onExplain,
  className,
}: BaziResultCardProps) {
  return (
    <GlassCard
      className={cn("space-y-4 px-3 py-4 sm:px-4", className)}
      data-testid="bazi-result-card"
    >
      <header className="text-center">
        <p className="font-[family-name:var(--font-serif)] text-[13px] tracking-ritual2 text-[var(--color-ink-plum)]">
          八 字 解 读
        </p>
        <p className="text-[11px] tracking-ritual text-[var(--color-accent-plum)]">
          {focus}
        </p>
      </header>

      <DivinationReadingSection
        aiText={aiText}
        readingStreaming={readingStreaming}
        withDivider={false}
        copyText={getBaziReportCopyText(aiText)}
      >
        <BaziStructuredReport
          aiText={aiText}
          chart={chart}
          focus={focus}
          ownerLabel={ownerLabel}
          birthSummary={birthSummary}
          readingStreaming={readingStreaming}
        />
      </DivinationReadingSection>

      {onExplain && (
        <button
          type="button"
          onClick={onExplain}
          className="h-11 w-full rounded-[12px] bg-gradient-to-r from-[#F0B8C8] to-[#C9A1D9] font-[family-name:var(--font-serif)] text-[14px] tracking-ritual text-white shadow-pill transition-opacity hover:opacity-90"
          data-testid="bazi-explain-cta"
        >
          读 · 细 说 命 盘
        </button>
      )}
    </GlassCard>
  );
}
