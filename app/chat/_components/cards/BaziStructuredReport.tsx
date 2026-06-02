"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { MeihuaReadingMarkdown } from "@/components/divination/MeihuaReadingMarkdown";
import { BAZI_REPORT_TEMPLATE } from "@/lib/ai/prompts/bazi-report-template";
import {
  isBaziReportSectionVisible,
  getBaziReportVisibleBlockIndex,
} from "@/lib/bazi/bazi-report-reveal";
import {
  isLegacyBaziMarkdownReport,
  isStructuredBaziReport,
  joinBaziReportSlotsForCopy,
  parseBaziReportSlots,
  resolveBaziReportSlots,
  type BaziReportSlots,
} from "@/lib/bazi/bazi-report-slots";
import type { BaziDayunRowMeta } from "@/lib/bazi/bazi-dayun-slot";
import { mergeDayunTableRows } from "@/lib/bazi/bazi-dayun-slot";
import { ASSISTANT_MARKDOWN_CLASS } from "./TextBubble";
import { BaziChartPanel, type BaziChartPanelProps } from "./BaziChartPanel";
import { BaziDayunTable } from "./BaziDayunTable";
import { BaziInterpretationBody } from "./BaziInterpretationBody";

type BaziStructuredReportChart = BaziChartPanelProps["chart"] & {
  dayunWithFortune?: readonly BaziDayunRowMeta[];
  currentDayunPillar?: string;
};

interface BaziStructuredReportProps {
  aiText: string;
  chart: BaziStructuredReportChart;
  focus: string;
  ownerLabel?: string;
  birthSummary?: string;
  /** 流式生成中：按块逐项展示，不预先露出后续章节标题 */
  readingStreaming?: boolean;
}

/**
 * 冻结模板渲染八字报告：命盘固定在「八字排盘 & 五行总解析」下，不依赖模型章节标题。
 */
export function BaziStructuredReport({
  aiText,
  chart,
  focus,
  ownerLabel,
  birthSummary,
  readingStreaming = false,
}: BaziStructuredReportProps) {
  if (isLegacyBaziMarkdownReport(aiText)) {
    return (
      <BaziInterpretationBody
        aiText={aiText}
        chart={chart}
        focus={focus}
        ownerLabel={ownerLabel}
        birthSummary={birthSummary}
      />
    );
  }

  const slots = useMemo(() => resolveBaziReportSlots(aiText), [aiText]);
  const visibleBlockIndex = useMemo(
    () => getBaziReportVisibleBlockIndex(aiText, slots, readingStreaming),
    [aiText, slots, readingStreaming],
  );

  return (
    <div className="space-y-4 text-left" data-testid="bazi-structured-report">
      {BAZI_REPORT_TEMPLATE.map((section) => {
        if (!isBaziReportSectionVisible(section.id, visibleBlockIndex)) {
          return null;
        }

        if (section.kind === "title" && section.title) {
          return (
            <h1
              key={section.id}
              className="font-[family-name:var(--font-serif)] text-[17px] font-bold tracking-ritual text-[var(--color-ink-plum)]"
            >
              {section.title}
            </h1>
          );
        }
        if (section.kind === "heading" && section.title) {
          return (
            <h2
              key={section.id}
              className="font-[family-name:var(--font-serif)] text-[15px] font-bold tracking-ritual text-[var(--color-ink-plum)]"
            >
              {section.title}
            </h2>
          );
        }
        if (section.kind === "chart") {
          return (
            <div key={section.id} className="flex w-full justify-center">
              <BaziChartPanel
                chart={chart}
                focus={focus}
                ownerLabel={ownerLabel}
                birthSummary={birthSummary}
              />
            </div>
          );
        }
        if (section.kind === "slot" && section.slot) {
          return (
            <SlotBody
              key={section.id}
              slotId={section.slot}
              text={slots[section.slot]}
              chart={chart}
              readingStreaming={readingStreaming}
            />
          );
        }
        return null;
      })}
    </div>
  );
}

function SlotBody({
  slotId,
  text,
  chart,
  readingStreaming,
}: {
  slotId: keyof BaziReportSlots;
  text: string;
  chart: BaziStructuredReportChart;
  readingStreaming: boolean;
}) {
  const dayun = chart?.dayunWithFortune;
  const currentPillar =
    chart.currentDayunPillar?.trim() || chart.currentLuck?.trim() || "";

  if (
    slotId === "part6" &&
    dayun &&
    dayun.length > 0 &&
    currentPillar
  ) {
    const { rows, prose } = mergeDayunTableRows(dayun, currentPillar, text, {
      streaming: readingStreaming,
    });
    return (
      <div data-testid="bazi-slot-part6">
        <BaziDayunTable rows={rows} prose={prose || undefined} />
      </div>
    );
  }

  if (!text.trim()) {
    return (
      <div
        className="min-h-[0.5rem]"
        data-testid={`bazi-slot-${slotId}`}
        data-empty="true"
      />
    );
  }
  return (
    <div data-testid={`bazi-slot-${slotId}`}>
      <MeihuaReadingMarkdown text={text} className={cn("text-sm", ASSISTANT_MARKDOWN_CLASS)} />
    </div>
  );
}

/** 结构化报告拼接正文，供复制按钮使用 */
export function getBaziReportCopyText(aiText: string): string {
  if (!isStructuredBaziReport(aiText)) return aiText;
  return joinBaziReportSlotsForCopy(parseBaziReportSlots(aiText));
}
