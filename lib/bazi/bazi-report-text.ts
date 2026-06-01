/**
 * 八字 AI 报告正文清洗：命盘由 BaziChartPanel 展示，去掉模型重复输出的四柱表格。
 */

const FOUR_PILLARS_HEADING = /^#{1,3}\s*四柱八字\s*$/im;

/** 命盘插入锚点：八字排盘章节标题（兼容模型省略「第二部分」） */
const CHART_ANCHOR_LINE =
  /^#{1,3}\s*(?:第[二2][部分节][：:\s]*)?八字排盘/im;

/** 无排盘标题时，插在五行统计正文之前 */
const WUXING_SECTION_LINE =
  /^#{1,3}\s*五行(?:完整统计|个数|能量)|^[12][、.．]\s*.*五行(?:个数|完整)/im;

const USER_INFO_SECTION = /^#{1,3}\s*.*(?:第一部分|用户基本信息|基本信息)/im;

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

export interface BaziChartInsertSplit {
  /** 命盘插入点之前（含第一部分等） */
  beforeInsert: string;
  /** 锚点标题行，如「## 八字排盘 & 五行总解析」 */
  anchorLine: string;
  /** 命盘之后继续的正文（五行统计、第三～十部分等） */
  afterInsert: string;
}

function findLineIndex(lines: string[], test: (line: string) => boolean): number {
  for (let i = 0; i < lines.length; i++) {
    if (test(lines[i]!.trim())) return i;
  }
  return -1;
}

/** 基本信息段结束后的下一节标题行（命盘插在此处） */
function findAfterUserInfoIndex(lines: string[]): number {
  const infoStart = findLineIndex(lines, (t) => USER_INFO_SECTION.test(t));
  if (infoStart < 0) return -1;
  for (let i = infoStart + 1; i < lines.length; i++) {
    const t = lines[i]!.trim();
    if (/^##\s+/.test(t) && !USER_INFO_SECTION.test(t)) return i;
  }
  return -1;
}

function splitAtLine(lines: string[], idx: number): BaziChartInsertSplit {
  const beforeInsert = lines.slice(0, idx).join("\n").trim();
  const anchorLine = lines[idx]?.trim() ?? "";
  const afterInsert = lines.slice(idx + 1).join("\n").trim();
  return { beforeInsert, anchorLine, afterInsert };
}

/**
 * 将报告拆成：前文 / 八字排盘标题 / 命盘后正文，
 * 供 UI 在「八字排盘 & 五行总解析」标题下插入可视化命盘。
 */
export function splitBaziReportForChartInsert(text: string): BaziChartInsertSplit {
  const cleaned = stripFourPillarsTableSection(text);
  const lines = cleaned.split("\n");

  const anchorIdx = findLineIndex(lines, (t) => CHART_ANCHOR_LINE.test(t));
  if (anchorIdx >= 0) return splitAtLine(lines, anchorIdx);

  const wuxingIdx = findLineIndex(lines, (t) => WUXING_SECTION_LINE.test(t));
  if (wuxingIdx >= 0) {
    return {
      beforeInsert: lines.slice(0, wuxingIdx).join("\n").trim(),
      anchorLine: "## 八字排盘 & 五行总解析",
      afterInsert: lines.slice(wuxingIdx).join("\n").trim(),
    };
  }

  const afterInfoIdx = findAfterUserInfoIndex(lines);
  if (afterInfoIdx >= 0) {
    return {
      beforeInsert: lines.slice(0, afterInfoIdx).join("\n").trim(),
      anchorLine: lines[afterInfoIdx]?.trim() || "## 八字排盘 & 五行总解析",
      afterInsert: lines.slice(afterInfoIdx + 1).join("\n").trim(),
    };
  }

  return { beforeInsert: cleaned, anchorLine: "", afterInsert: "" };
}

/** @deprecated 使用 splitBaziReportForChartInsert */
export function splitBaziReportAtPart2(text: string): {
  beforePart2: string;
  part2AndAfter: string;
} {
  const { beforeInsert, anchorLine, afterInsert } = splitBaziReportForChartInsert(text);
  if (!anchorLine && !afterInsert) {
    return { beforePart2: beforeInsert, part2AndAfter: "" };
  }
  const part2AndAfter = [anchorLine, afterInsert].filter(Boolean).join("\n");
  return { beforePart2: beforeInsert, part2AndAfter };
}
