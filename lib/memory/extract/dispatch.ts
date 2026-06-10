import "server-only";
import type { ExtractionResult } from "../types";
import { mergePersona } from "../repo/persona";
import { appendEvent } from "../repo/events";
import { appendState } from "../repo/states";

export interface DispatchCounts {
  persona: number;
  events: number;
  states: number;
}

/**
 * 三层分流落库：人格增量 merge / 事件 append / 状态 append。
 * 单条失败不影响其它（尽量多落，错误吞掉记日志）。
 */
export async function dispatchExtraction(
  userId: string,
  result: ExtractionResult,
  sourceRef?: string,
): Promise<DispatchCounts> {
  const counts: DispatchCounts = { persona: 0, events: 0, states: 0 };

  if (result.personaDelta && Object.keys(result.personaDelta).length > 0) {
    try {
      await mergePersona(userId, result.personaDelta);
      counts.persona = Object.keys(result.personaDelta).length;
    } catch (e) {
      console.error("[memory] persona merge 失败", e);
    }
  }

  for (const ev of result.events) {
    try {
      await appendEvent(userId, ev);
      counts.events++;
    } catch (e) {
      console.error("[memory] event append 失败", e);
    }
  }

  for (const st of result.states) {
    try {
      await appendState(userId, st, sourceRef);
      counts.states++;
    } catch (e) {
      console.error("[memory] state append 失败", e);
    }
  }

  return counts;
}
