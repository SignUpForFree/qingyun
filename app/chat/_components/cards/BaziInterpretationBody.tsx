"use client";

import { MeihuaReadingMarkdown } from "@/components/divination/MeihuaReadingMarkdown";
import {
  splitBaziReportForChartInsert,
  stripFourPillarsTableSection,
} from "@/lib/bazi/bazi-report-text";
import { BaziChartPanel, type BaziChartPanelProps } from "./BaziChartPanel";

interface BaziInterpretationBodyProps {
  aiText: string;
  chart: BaziChartPanelProps["chart"];
  focus: string;
  ownerLabel?: string;
  birthSummary?: string;
}

/**
 * 解读正文：在「八字排盘 & 五行总解析」标题下嵌入可视化命盘，其后接五行等文字解读。
 */
export function BaziInterpretationBody({
  aiText,
  chart,
  focus,
  ownerLabel,
  birthSummary,
}: BaziInterpretationBodyProps) {
  const cleaned = stripFourPillarsTableSection(aiText);
  const { beforeInsert, anchorLine, afterInsert } = splitBaziReportForChartInsert(cleaned);

  const chartBlock = (
    <BaziChartPanel
      chart={chart}
      focus={focus}
      ownerLabel={ownerLabel}
      birthSummary={birthSummary}
    />
  );

  // 无法识别插入点：全文在前，命盘兜底放末（旧数据兼容）
  if (!anchorLine && !afterInsert) {
    return (
      <div className="space-y-4" data-testid="bazi-interpretation-body">
        {beforeInsert.trim() ? (
          <MeihuaReadingMarkdown text={beforeInsert} className="text-sm" />
        ) : null}
        {chartBlock}
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="bazi-interpretation-body">
      {beforeInsert.trim() ? (
        <MeihuaReadingMarkdown text={beforeInsert} className="text-sm" />
      ) : null}
      <div className="space-y-3">
        {anchorLine ? (
          <MeihuaReadingMarkdown text={anchorLine} className="text-sm" />
        ) : null}
        {chartBlock}
        {afterInsert.trim() ? (
          <MeihuaReadingMarkdown text={afterInsert} className="text-sm" />
        ) : null}
      </div>
    </div>
  );
}
