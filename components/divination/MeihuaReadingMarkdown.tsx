"use client";

import { normalizeHeadingLines } from "@/lib/meihua/markdown-headings";
import { cn } from "@/lib/utils";

export { normalizeHeadingLines };

/**
 * 梅花《测算结果解读》轻量 Markdown 渲染
 */
export function MeihuaReadingMarkdown({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const normalized = normalizeHeadingLines(text);
  const blocks = normalized.split(/\n\n+/).filter((b) => b.trim().length > 0);
  return (
    <div
      className={cn(
        "space-y-4 text-[13px] leading-[1.85] text-[var(--color-ink-plum)]",
        className,
      )}
      data-testid="meihua-reading-markdown"
    >
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </div>
  );
}

type BlockSegment =
  | { kind: "line"; line: string }
  | { kind: "table"; lines: string[] };

function Block({ block }: { block: string }) {
  const lines = block.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;

  if (lines.length === 1) {
    return <Line line={lines[0]!} />;
  }

  const segments = partitionBlockLines(lines);

  if (segments.length === 1 && segments[0]!.kind === "table") {
    return <TableBlock lines={segments[0]!.lines} />;
  }

  const allList = lines.every((l) => /^\s*[-*]\s+/.test(l));
  if (allList) {
    return (
      <ul className="list-disc space-y-1.5 pl-5">
        {lines.map((l, i) => (
          <li key={i}>
            <Inline text={l.replace(/^\s*[-*]\s+/, "")} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-2">
      {segments.map((seg, i) =>
        seg.kind === "table" ? (
          <TableBlock key={i} lines={seg.lines} />
        ) : (
          <Line key={i} line={seg.line} />
        ),
      )}
    </div>
  );
}

/** 将段落拆成普通行与连续的 Markdown / Tab 表格行 */
function partitionBlockLines(lines: string[]): BlockSegment[] {
  const segments: BlockSegment[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (isPipeTableLine(line) || isPipeSeparatorLine(line)) {
      const tableLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i]!;
        if (isPipeTableLine(cur) || isPipeSeparatorLine(cur)) {
          tableLines.push(cur);
          i += 1;
          continue;
        }
        break;
      }
      segments.push({ kind: "table", lines: tableLines });
      continue;
    }
    if (line.includes("\t") || /^体卦（问卦者自身）/.test(line.trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && (lines[i]!.includes("\t") || /^体卦（问卦者自身）/.test(lines[i]!.trim()))) {
        tableLines.push(lines[i]!);
        i += 1;
      }
      segments.push({ kind: "table", lines: tableLines });
      continue;
    }
    segments.push({ kind: "line", line });
    i += 1;
  }
  return segments;
}

function isPipeTableLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes("|")) return false;
  if (isPipeSeparatorLine(t)) return false;
  const cells = splitPipeTableRow(t);
  return cells.length >= 2;
}

function isPipeSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!/^\|/.test(t)) return false;
  return /^\|[\s\-:|]+\|$/.test(t) && !/[一-龥A-Za-z0-9]{2,}/.test(t);
}

function TableBlock({ lines }: { lines: string[] }) {
  const dataLines = lines.filter((l) => !isPipeSeparatorLine(l));
  const rows = dataLines.map((l) => splitTableRow(l)).filter((r) => r.length > 0);
  if (rows.length === 0) return null;

  const hasPipeHeader =
    lines.some(isPipeSeparatorLine) && rows.length >= 2;
  const headerRow = hasPipeHeader ? rows[0] : null;
  const bodyRows = hasPipeHeader ? rows.slice(1) : rows;

  return (
    <div
      className="overflow-x-auto rounded-lg border border-[var(--color-accent-lavender)]/25 bg-white/20"
      data-testid="markdown-table"
    >
      <table className="w-full min-w-[280px] border-collapse text-left text-[12px]">
        {headerRow ? (
          <thead>
            <tr className="border-b border-[var(--color-accent-lavender)]/25 bg-white/30">
              {headerRow.map((cell, j) => (
                <th
                  key={j}
                  className="px-2.5 py-2 font-semibold text-[var(--color-ink-plum)]"
                >
                  <Inline text={cell} />
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {bodyRows.map((cells, i) => (
            <tr
              key={i}
              className={cn(
                !headerRow && i === 0 && "font-semibold text-[var(--color-ink-plum)]",
                (headerRow || i > 0) && "border-t border-[var(--color-accent-lavender)]/15",
              )}
            >
              {cells.map((cell, j) => (
                <td key={j} className="px-2.5 py-2 align-top">
                  <Inline text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function splitTableRow(line: string): string[] {
  const t = line.trim();
  if (t.includes("|")) return splitPipeTableRow(t);
  if (line.includes("\t")) {
    return line.split("\t").map((c) => c.trim());
  }
  return line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
}

function splitPipeTableRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|")) t = t.slice(0, -1);
  return t.split("|").map((c) => c.trim());
}

function Line({ line }: { line: string }) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  if (/^-{3,}$/.test(trimmed) || /^_{3,}$/.test(trimmed)) {
    return (
      <hr
        aria-hidden
        className="border-0 border-t border-[var(--color-accent-lavender)]/35"
      />
    );
  }

  const quote = trimmed.match(/^>\s+(.+)$/);
  if (quote) {
    return (
      <blockquote className="border-l-2 border-[var(--color-accent-lavender)]/50 pl-3 text-[var(--color-ink-mist)] italic">
        <Inline text={quote[1]!} />
      </blockquote>
    );
  }

  const heading = parseHeadingLine(trimmed);
  if (heading) {
    return <Heading level={heading.level} title={heading.title} />;
  }

  if (isGuaSubhead(trimmed)) {
    return (
      <p className="font-[family-name:var(--font-serif)] text-[14px] font-semibold text-[var(--color-ink-plum)]">
        <Inline text={trimmed} />
      </p>
    );
  }

  if (/^\s*[-*]\s+/.test(trimmed)) {
    return (
      <p>
        <Inline text={trimmed.replace(/^\s*[-*]\s+/, "• ")} />
      </p>
    );
  }

  return (
    <p>
      <Inline text={trimmed} />
    </p>
  );
}

function isGuaSubhead(line: string): boolean {
  return /^(本卦|互卦|变卦)(\s*·|\s{2,})/.test(line);
}

function parseHeadingLine(trimmed: string): { level: 1 | 2 | 3; title: string } | null {
  const fullWrap = trimmed.match(/^\*\*(#{1,3}\s+.+?)\*\*$/);
  if (fullWrap) {
    return parseHashTitle(fullWrap[1]!);
  }

  const partialWrap = trimmed.match(/^\*\*(#{1,3}\s+[^*]+)\*\*(?:\s+(.+))?$/);
  if (partialWrap) {
    const base = parseHashTitle(partialWrap[1]!);
    if (!base) return null;
    const suffix = partialWrap[2]?.trim();
    return {
      level: base.level,
      title: suffix ? `${base.title} · ${suffix}` : base.title,
    };
  }

  const bare = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (bare) {
    const level = bare[1]!.length as 1 | 2 | 3;
    let title = bare[2]!.trim();
    title = title.replace(/：\s*$/, "");
    return { level, title };
  }

  /** 八字 / 解梦：整行 **章节标题**（允许行尾冒号在 ** 外） */
  const boldSection = trimmed.match(/^\*\*(.+?)\*\*(?:\s*[:：])?\s*$/);
  if (boldSection && !boldSection[1]!.includes("#")) {
    return { level: 2, title: boldSection[1]!.trim() };
  }

  /** 八字：第二部分：xxx（无 markdown 包裹） */
  const cnPart = trimmed.match(/^第[一二三四五六七八九十百]+部分[：:]\s*(.+)$/);
  if (cnPart) {
    return { level: 2, title: trimmed.replace(/：\s*$/, "").trim() };
  }

  return null;
}

function parseHashTitle(raw: string): { level: 1 | 2 | 3; title: string } | null {
  const m = raw.match(/^(#{1,3})\s+(.+)$/);
  if (!m) return null;
  let title = m[2]!.trim().replace(/：\s*$/, "");
  return { level: m[1]!.length as 1 | 2 | 3, title };
}

function Heading({ level, title }: { level: 1 | 2 | 3; title: string }) {
  const cls = "font-[family-name:var(--font-serif)] text-[var(--color-ink-plum)]";
  if (level === 1) {
    return (
      <h1 className={cn(cls, "text-[17px] font-bold tracking-ritual")}>{title}</h1>
    );
  }
  if (level === 2) {
    return (
      <h2 className={cn(cls, "text-[15px] font-bold tracking-ritual")}>{title}</h2>
    );
  }
  return <h3 className={cn(cls, "text-[14px] font-bold")}>{title}</h3>;
}

function Inline({ text }: { text: string }) {
  const stripped = text.replace(/^#{1,3}\s+/, "");
  const parts = stripped.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        const bold = part.match(/^\*\*([^*]+)\*\*$/);
        if (bold) {
          const inner = bold[1]!.replace(/^#{1,3}\s+/, "").replace(/：\s*$/, "");
          return (
            <strong key={i} className="font-semibold text-[var(--color-ink-plum)]">
              {inner}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}
