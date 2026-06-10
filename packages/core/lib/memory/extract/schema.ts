import { z } from "zod";
import type { ExtractionResult } from "../types";

/**
 * 统一萃取 LLM 输出的 zod schema（单次解析、三层分流）。
 * 容错：字段缺失给默认值，未知字段忽略，让 LLM 偶发不规整也不至于整条丢弃。
 */
export const extractedEventSchema = z.object({
  eventType: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  coreImpact: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  statusTag: z.enum(["ongoing", "ended", "historical"]).default("ongoing"),
  isCurrent: z.boolean().default(true),
});

export const extractedStateSchema = z.object({
  dimension: z.string().min(1),
  content: z.string().min(1),
  emotion: z.string().optional(),
  periodLabel: z.string().optional(),
  isCurrent: z.boolean().default(true),
});

export const extractionResultSchema = z.object({
  personaDelta: z.record(z.string(), z.array(z.string())).default({}),
  events: z.array(extractedEventSchema).default([]),
  states: z.array(extractedStateSchema).default([]),
});

/**
 * 宽松解析 LLM 文本输出（可能带 ```json fence / 前后噪音）。
 * 解析失败返回空结果（视为 skipped），绝不抛。
 */
export function parseExtraction(raw: string): ExtractionResult {
  const json = extractJsonBlock(raw);
  if (!json) return { personaDelta: {}, events: [], states: [] };
  const parsed = extractionResultSchema.safeParse(json);
  if (!parsed.success) return { personaDelta: {}, events: [], states: [] };
  return parsed.data;
}

function extractJsonBlock(raw: string): unknown {
  const trimmed = raw.trim();
  // 去掉 ```json ... ``` fence
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenceMatch ? fenceMatch[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    // 兜底：截取第一个 { 到最后一个 }
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
