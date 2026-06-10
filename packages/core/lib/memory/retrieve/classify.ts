import type { RecallScope } from "../types";

/**
 * 检索意图判定（需求文档 §六.3.1 / 规则8）：决定状态后置过滤策略。
 *   current → 只看当前生效状态（屏蔽历史）
 *   past    → 全量召回历史时序
 *   generic → 当前 + 关键历史
 *
 * 轻量关键词启发式，无 LLM 调用（零额外 token）。
 */
const PAST_PATTERNS = [
  "以前",
  "之前",
  "过去",
  "曾经",
  "当年",
  "那时",
  "那段",
  "上一",
  "前任",
  "历史",
  "经历过",
  "小时候",
  "去年",
  "前年",
];

const CURRENT_PATTERNS = [
  "现在",
  "目前",
  "最近",
  "当前",
  "如今",
  "这阵",
  "这段时间",
  "近期",
  "今天",
  "此刻",
];

export function classifyRecallScope(text: string): RecallScope {
  const hasPast = PAST_PATTERNS.some((p) => text.includes(p));
  const hasCurrent = CURRENT_PATTERNS.some((p) => text.includes(p));
  if (hasPast && !hasCurrent) return "past";
  if (hasCurrent && !hasPast) return "current";
  return "generic";
}
