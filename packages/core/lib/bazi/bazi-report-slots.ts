import {
  BAZI_REPORT_SLOT_IDS,
  BAZI_REPORT_TEMPLATE,
  BAZI_SLOT_DELIMITERS,
  type BaziReportSlotId,
} from "@/lib/ai/prompts/bazi-report-template";

const FROZEN_HEADING_TITLES = BAZI_REPORT_TEMPLATE.filter((s) => s.title).map(
  (s) => s.title!,
);

/** 历史模板标题（兼容旧会话清洗） */
const LEGACY_HEADING_TITLES = ["玄学开运干货"];

function normalizeHeadingLine(line: string): string {
  return line
    .replace(/^#{1,6}\s*/, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, "")
    .replace(/[&＆]/g, "")
    .trim();
}

function isDuplicateFrozenHeading(line: string): boolean {
  const t = normalizeHeadingLine(line);
  if (!t) return false;
  const allTitles = [...FROZEN_HEADING_TITLES, ...LEGACY_HEADING_TITLES];
  for (const title of allTitles) {
    const n = normalizeHeadingLine(title);
    if (t === n || t.includes(n) || n.includes(t)) return true;
  }
  if (/^开运干货清单$/.test(t)) return true;
  if (/^贵人与小人$/.test(t)) return true;
  if (/^六亲缘分解析$/.test(t)) return true;
  if (/^近两年流年运势$/.test(t)) return true;
  if (/^当前大运深度拆解$/.test(t)) return true;
  if (/^四大核心分项解读$/.test(t)) return true;
  if (/^十神深度心性解读$/.test(t)) return true;
  if (/^命局总结/.test(t)) return true;
  return false;
}

export type BaziReportSlots = Record<BaziReportSlotId, string>;

/** 是否为新槽位格式（有分界标记即走冻结模板渲染） */
export function isStructuredBaziReport(text: string): boolean {
  return Object.values(BAZI_SLOT_DELIMITERS).some((d) => text.includes(d));
}

/** 历史会话：模型自造 ## 章节、无槽位分界 */
export function isLegacyBaziMarkdownReport(text: string): boolean {
  const t = text.trim();
  if (!t || isStructuredBaziReport(text)) return false;
  return (
    /#{1,3}\s*第[一二三四五六七八九十]+部分/.test(t) ||
    /#{1,3}\s*八字排盘/.test(t) ||
    (/用户专属八字详解报告/.test(t) && /#{1,3}/.test(t))
  );
}

/**
 * 解析槽位；流式尚未输出分界时，暂将全文放入 part1，避免空白。
 */
export function resolveBaziReportSlots(raw: string): BaziReportSlots {
  if (!isStructuredBaziReport(raw)) {
    const slots = createEmptyBaziReportSlots();
    const trimmed = (raw ?? "").trim();
    if (trimmed) slots.part1 = trimmed;
    return slots;
  }
  return parseBaziReportSlots(raw);
}

/** 每请求独立空槽（无全局可变共享） */
export function createEmptyBaziReportSlots(): BaziReportSlots {
  return Object.fromEntries(BAZI_REPORT_SLOT_IDS.map((id) => [id, ""])) as BaziReportSlots;
}

/**
 * 按分界标记提取各槽正文（与流式出现顺序无关，避免章节标题漂移）
 */
export function parseBaziReportSlots(raw: string): BaziReportSlots {
  const slots = createEmptyBaziReportSlots();
  const text = raw ?? "";

  for (const id of BAZI_REPORT_SLOT_IDS) {
    const marker = BAZI_SLOT_DELIMITERS[id];
    const startIdx = text.indexOf(marker);
    if (startIdx < 0) continue;

    const contentStart = startIdx + marker.length;
    let contentEnd = text.length;

    for (const otherId of BAZI_REPORT_SLOT_IDS) {
      if (otherId === id) continue;
      const otherMarker = BAZI_SLOT_DELIMITERS[otherId];
      const otherIdx = text.indexOf(otherMarker, contentStart);
      if (otherIdx >= 0 && otherIdx < contentEnd) {
        contentEnd = otherIdx;
      }
    }

    slots[id] = sanitizeSlotBody(text.slice(contentStart, contentEnd));
  }

  return slots;
}

/** 去掉槽内误输出的章节标题行、四柱管道表、敏感词 */
function sanitizeSlotBody(body: string): string {
  return body
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (!t) return true;
      if (/^#{1,3}\s*第[一二三四五六七八九十百]+部分/.test(t)) return false;
      if (/^#{1,3}\s*八字排盘/.test(t)) return false;
      if (/^#{1,3}\s*四柱八字/.test(t)) return false;
      if (/^#{1,3}\s*用户基本信息/.test(t)) return false;
      if (isDuplicateFrozenHeading(t)) return false;
      return true;
    })
    .join("\n")
    .replace(/玄学/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 复制用：拼接各槽正文 */
export function joinBaziReportSlotsForCopy(slots: BaziReportSlots): string {
  return BAZI_REPORT_SLOT_IDS.map((id) => slots[id]?.trim())
    .filter(Boolean)
    .join("\n\n");
}
