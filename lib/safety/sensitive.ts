/**
 * 敏感词 / 高危内容前置过滤（spec §6.5）
 *
 * 基于 @qingyun/content-safety（ToolGood.Words Aho-Corasick 算法）
 *   - hard → 拒绝 + CONTENT_BLOCKED
 *   - soft → 放行但带心理热线文案
 */

import { getSafetyChecker } from "./adapter";

export type { SafetyLevel, SafetyResult, SafetyCode } from "@qingyun/content-safety";
export {
  CONTENT_BLOCKED_CODE,
  CONTENT_SOFT_FLAG_CODE,
} from "@qingyun/content-safety";

export function classifySafety(text: string) {
  return getSafetyChecker().classifyInput(text);
}
