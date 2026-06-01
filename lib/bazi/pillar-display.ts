/**
 * 命盘 UI 四柱展示顺序（左 → 右）。
 *
 * 传统竖排从右往左读为「年、月、日、时」；横排命盘则对应为「时、日、月、年」，
 * 与维基百科四柱表及主流排盘习惯一致（参见 zh.wikipedia.org 八字排盘示例）。
 */
export const BAZI_PILLAR_DISPLAY_ORDER = ["hour", "day", "month", "year"] as const;

export type BaziPillarKey = (typeof BAZI_PILLAR_DISPLAY_ORDER)[number];

export const BAZI_PILLAR_LABELS: Record<BaziPillarKey, string> = {
  hour: "时 柱",
  day: "日 柱",
  month: "月 柱",
  year: "年 柱",
};

/** 五行展示顺序：相生序 木→火→土→金→水 */
export const WUXING_DISPLAY_ORDER = ["木", "火", "土", "金", "水"] as const;

export function pillarTenGodLabel(
  key: BaziPillarKey,
  tenGods: { year: string; month: string; hour: string },
): string {
  if (key === "day") return "日 主";
  return tenGods[key] ?? "";
}
