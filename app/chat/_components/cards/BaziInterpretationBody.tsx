"use client";

import { MeihuaReadingMarkdown } from "@/components/divination/MeihuaReadingMarkdown";
import { splitBaziReportAtPart2, stripFourPillarsTableSection } from "@/lib/bazi/bazi-report-text";
import { BaziChartPanel, type BaziChartPanelProps } from "./BaziChartPanel";

interface BaziInterpretationBodyProps {
  aiText: string;
  chart: BaziChartPanelProps["chart"];
  focus: string;
  ownerLabel?: string;
  birthSummary?: string;
}

/**
 * 解读正文：第二部分嵌入「八字命盘」可视化，去掉 AI 重复的四柱管道表。
 */
export function BaziInterpretationBody({
  aiText,
  chart,
  focus,
  ownerLabel,
  birthSummary,
}: BaziInterpretationBodyProps) {
  const cleaned = stripFourPillarsTableSection(aiText);
  const { beforePart2, part2AndAfter } = splitBaziReportAtPart2(cleaned);

  if (!part2AndAfter) {
    return (
      <div className="space-y-4" data-testid="bazi-interpretation-body">
        {cleaned.trim() ? <MeihuaReadingMarkdown text={cleaned} className="text-sm" /> : null}
        <div className="space-y-2">
          <h3 className="font-[family-name:var(--font-serif)] text-[15px] font-bold tracking-ritual text-[var(--color-ink-plum)]">
            八字命盘
          </h3>
          <BaziChartPanel
            chart={chart}
            focus={focus}
            ownerLabel={ownerLabel}
            birthSummary={birthSummary}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="bazi-interpretation-body">
      {beforePart2 ? <MeihuaReadingMarkdown text={beforePart2} className="text-sm" /> : null}
      <div className="space-y-3">
        <MeihuaReadingMarkdown
          text={part2TitleOnly(part2AndAfter)}
          className="text-sm"
        />
        <div className="space-y-2">
          <h3 className="font-[family-name:var(--font-serif)] text-[15px] font-bold tracking-ritual text-[var(--color-ink-plum)]">
            八字命盘
          </h3>
          <BaziChartPanel
            chart={chart}
            focus={focus}
            ownerLabel={ownerLabel}
            birthSummary={birthSummary}
          />
        </div>
        {(() => {
          const body = part2BodyWithoutTitle(part2AndAfter);
          return body ? <MeihuaReadingMarkdown text={body} className="text-sm" /> : null;
        })()}
      </div>
    </div>
  );
}

/** 仅保留第二部分标题行 */
function part2TitleOnly(part2: string): string {
  const first = part2.split("\n")[0]?.trim() ?? "";
  return first.startsWith("##") ? first : "## 第二部分：八字排盘 & 五行总解析";
}

/** 第二部分除标题外的正文（已剥离四柱表） */
function part2BodyWithoutTitle(part2: string): string {
  const lines = part2.split("\n");
  if (lines.length <= 1) return "";
  return stripFourPillarsTableSection(lines.slice(1).join("\n").trim());
}
