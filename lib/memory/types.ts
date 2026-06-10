/**
 * 记忆系统公共类型
 */

/** Milvus 单条记录的标量元数据（与 vector 一起存，用于带过滤 ANN） */
export interface MemoryVectorMeta {
  /** 业务主键：layer2 → memory_events.id；layer3 → memory_states.id */
  mem_id: string;
  user_id: string;
  /** 记忆层级：2 = 重大事件；3 = 全周期状态 */
  layer: 2 | 3;
  /** layer2=event_type / layer3=dimension */
  category: string;
  /** ongoing/ended/historical（layer2）或 current/history（layer3 用 is_current 映射） */
  status_tag: string;
  is_current: boolean;
  created_ts: number;
}

/** 向量检索命中结果 */
export interface MemoryHit extends MemoryVectorMeta {
  score: number;
  /** 从 SQLite 回填的可读文本（summary / content） */
  text: string;
}

/** 检索意图：决定状态后置过滤策略（需求文档 §六.3.1 / 规则8） */
export type RecallScope = "current" | "past" | "generic";

/** 统一萃取的三层分流结果（LLM 输出 → zod 校验后的结构） */
export interface ExtractionResult {
  /** 第一层人格增量（分类 → 文本碎片数组），空对象表示无增量 */
  personaDelta: Record<string, string[]>;
  /** 第二层重大事件 */
  events: ExtractedEvent[];
  /** 第三层全周期状态 */
  states: ExtractedState[];
}

export interface ExtractedEvent {
  eventType: string;
  title: string;
  summary: string;
  coreImpact?: string;
  startTime?: string;
  endTime?: string;
  statusTag: "ongoing" | "ended" | "historical";
  isCurrent: boolean;
}

export interface ExtractedState {
  dimension: string;
  content: string;
  emotion?: string;
  periodLabel?: string;
  isCurrent: boolean;
}
