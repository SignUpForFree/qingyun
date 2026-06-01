/**
 * 八字 AI 报告正文清洗：命盘由 BaziChartPanel 展示，去掉模型重复输出的四柱表格。
 */

const PART2_HEAD =
  /##\s*第二部分[：:][^\n]*\n|##\s*第二部分\s*八字排盘[^\n]*\n/i;

const FOUR_PILLARS_HEADING = /^#{1,3}\s*四柱八字\s*$/im;

/** Markdown 管道表（柱位 | 天干 …） */
function isPipeTableLine(line: string): boolean {
  const t = line.trim();
  return /^\|.+\|$/.test(t) || /^\|[\s\-:|]+\|$/.test(t);
}

/** 去掉「四柱八字」标题及其后连续的管道表块 */
export function stripFourPillarsTableSection(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (FOUR_PILLARS_HEADING.test(line.trim())) {
      i += 1;
      while (i < lines.length) {
        const cur = lines[i]!.trim();
        if (!cur) {
          i += 1;
          continue;
        }
        if (isPipeTableLine(cur)) {
          i += 1;
          continue;
        }
        break;
      }
      continue;
    }
    if (
      /柱位/.test(line) &&
      line.includes("|") &&
      i + 1 < lines.length &&
      isPipeTableLine(lines[i + 1] ?? "")
    ) {
      while (i < lines.length && (lines[i]!.trim() === "" || isPipeTableLine(lines[i]!))) {
        i += 1;
      }
      continue;
    }
    out.push(line);
    i += 1;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function splitBaziReportAtPart2(text: string): {
  beforePart2: string;
  part2AndAfter: string;
} {
  const cleaned = stripFourPillarsTableSection(text);
  const match = cleaned.match(PART2_HEAD);
  if (!match || match.index === undefined) {
    return { beforePart2: cleaned, part2AndAfter: "" };
  }
  const idx = match.index;
  return {
    beforePart2: cleaned.slice(0, idx).trim(),
    part2AndAfter: cleaned.slice(idx).trim(),
  };
}
