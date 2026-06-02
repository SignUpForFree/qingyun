import type { FortuneLevel } from "@/lib/bazi/labels";

export interface BaziDayunRowMeta {
  pillar: string;
  startAge: number;
  endAge: number;
  fortune: FortuneLevel;
}

export interface BaziDayunTableRow {
  pillar: string;
  ageLabel: string;
  fortuneLabel: string;
  interpretation: string;
  isCurrent: boolean;
}

const FORTUNE_DISPLAY: Record<FortuneLevel, string> = {
  大吉: "运势大吉",
  吉: "运势吉",
  平: "运势平",
  凶: "运势凶",
  大凶: "运势大凶",
};

function splitPipeRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|")) t = t.slice(0, -1);
  return t.split("|").map((c) => c.trim());
}

function isPipeSeparator(line: string): boolean {
  const t = line.trim();
  return /^\|[\s\-:|]+\|$/.test(t) && !/[一-龥A-Za-z0-9]{2,}/.test(t);
}

function normalizePillar(cell: string): string {
  const m = cell.match(/[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/);
  return m ? m[0] : cell.replace(/\s+/g, "").slice(0, 2);
}

/** 从槽位正文解析 LLM 表格里的「运程解读」列 */
export function parseDayunInterpretationsFromSlot(
  slotText: string,
): { byPillar: Record<string, string>; prose: string } {
  const byPillar: Record<string, string> = {};
  const proseLines: string[] = [];
  const lines = (slotText ?? "").split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed.includes("|") || isPipeSeparator(trimmed)) {
      if (trimmed && !isPipeSeparator(trimmed)) proseLines.push(line);
      i += 1;
      continue;
    }

    const tableLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i]!.trim();
      if (cur.includes("|")) {
        tableLines.push(cur);
        i += 1;
      } else break;
    }

    const dataLines = tableLines.filter((l) => !isPipeSeparator(l));
    if (dataLines.length === 0) continue;

    const firstCells = splitPipeRow(dataLines[0]!);
    const hasHeader = firstCells.some((c) => /大运|年龄|运势|运程/.test(c));
    let interpretCol = firstCells.length - 1;
    let bodyStart = 0;

    if (hasHeader) {
      interpretCol = firstCells.findIndex((c) => /运程|解读/.test(c));
      if (interpretCol < 0) interpretCol = firstCells.length - 1;
      bodyStart = 1;
    }

    for (let r = bodyStart; r < dataLines.length; r++) {
      const cells = splitPipeRow(dataLines[r]!);
      if (cells.length < 2) continue;
      const pillar = normalizePillar(cells[0] ?? "");
      const interpret = (cells[interpretCol] ?? "").trim();
      if (pillar && interpret) byPillar[pillar] = interpret;
    }
  }

  const prose = proseLines
    .join("\n")
    .replace(/\*\*大运[^*]*\*\*/g, "")
    .trim();

  return { byPillar, prose };
}

/** 当前大运起连续展示 count 步（默认 3 步） */
export function selectDayunRowsForDisplay(
  dayun: readonly BaziDayunRowMeta[],
  currentPillar: string,
  count = 3,
): BaziDayunRowMeta[] {
  if (dayun.length === 0) return [];
  const idx = dayun.findIndex((d) => d.pillar === currentPillar);
  const start = idx >= 0 ? idx : 0;
  return dayun.slice(start, start + count);
}

export function buildDayunInterpretationFallback(
  row: BaziDayunRowMeta,
  isCurrent: boolean,
): string {
  const hint: Record<FortuneLevel, string> = {
    大吉: "气场顺畅，适合主动开拓与把握机遇",
    吉: "整体向好，宜稳扎稳打、积累实力",
    平: "起伏不大，以守为主、适时调整",
    凶: "压力偏多，注意节奏与情绪管理",
    大凶: "挑战较多，宜谨慎决策、借力贵人",
  };
  const tail = hint[row.fortune] ?? "顺势而为即可";
  return isCurrent
    ? `当前行${row.pillar}运，${tail}。`
    : `进入${row.pillar}运后，${tail}，可提前规划。`;
}

export function mergeDayunTableRows(
  dayun: readonly BaziDayunRowMeta[],
  currentPillar: string,
  slotText: string,
  opts?: { streaming?: boolean; rowCount?: number },
): { rows: BaziDayunTableRow[]; prose: string } {
  const { byPillar, prose } = parseDayunInterpretationsFromSlot(slotText);
  const selected = selectDayunRowsForDisplay(dayun, currentPillar, opts?.rowCount ?? 3);

  const rows: BaziDayunTableRow[] = selected.map((d) => {
    const isCurrent = d.pillar === currentPillar;
    let interpretation = byPillar[d.pillar]?.trim() ?? "";
    if (!interpretation) {
      interpretation = opts?.streaming
        ? "解读生成中…"
        : buildDayunInterpretationFallback(d, isCurrent);
    }
    return {
      pillar: d.pillar,
      ageLabel: `${d.startAge}-${d.endAge}岁`,
      fortuneLabel: isCurrent
        ? `${FORTUNE_DISPLAY[d.fortune]} · 当前大运`
        : FORTUNE_DISPLAY[d.fortune],
      interpretation,
      isCurrent,
    };
  });

  return { rows, prose };
}
