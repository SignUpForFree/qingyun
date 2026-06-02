"use client";

import { MeihuaReadingMarkdown } from "@/components/divination/MeihuaReadingMarkdown";
import { ASSISTANT_MARKDOWN_CLASS } from "./TextBubble";
import type { BaziDayunTableRow } from "@/lib/bazi/bazi-dayun-slot";
import { cn } from "@/lib/utils";

interface BaziDayunTableProps {
  rows: BaziDayunTableRow[];
  prose?: string;
  className?: string;
}

/**
 * 大运展示：移动端用紧凑卡片（避免四列表格把「运程解读」挤成窄条拉高整表）
 */
export function BaziDayunTable({ rows, prose, className }: BaziDayunTableProps) {
  if (rows.length === 0) return null;

  return (
    <div className={cn("space-y-2", className)} data-testid="bazi-dayun-table">
      {prose ? (
        <MeihuaReadingMarkdown text={prose} className={cn("text-sm", ASSISTANT_MARKDOWN_CLASS)} />
      ) : null}
      <div className="space-y-2">
        {rows.map((row) => (
          <article
            key={row.pillar}
            data-testid={`bazi-dayun-row-${row.pillar}`}
            className={cn(
              "rounded-[10px] border border-[var(--color-accent-lavender)]/25 bg-white/25 px-3 py-2",
              row.isCurrent && "border-[var(--color-accent-plum)]/35 bg-[var(--color-accent-lavender)]/12",
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className="font-[family-name:var(--font-serif)] text-[15px] leading-none tracking-ritual text-[var(--color-ink-plum)]"
                data-testid="bazi-dayun-pillar"
              >
                {row.pillar}
              </span>
              <span className="text-[11px] text-[var(--color-ink-fade)]">{row.ageLabel}</span>
              <span
                className={cn(
                  "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[10px] leading-tight",
                  row.isCurrent
                    ? "bg-[var(--color-accent-plum)]/15 text-[var(--color-accent-plum)]"
                    : "bg-white/50 text-[var(--color-ink-mist)]",
                )}
              >
                {row.fortuneLabel}
              </span>
            </div>
            <p className="mt-1.5 text-left text-[12px] leading-[1.65] text-[var(--color-ink-plum)]">
              {row.interpretation}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
