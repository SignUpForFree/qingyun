import type { ReadableStreamDefaultController } from "stream/web";
import { sanitizeAiOutput, type SanitizeAiOutputOptions } from "@/lib/ai/output-sanitizer";
import { frame, safeEnqueue } from "@/lib/chat/sse";
import {
  buildAssistantRetractPayload,
  getSafetyOutputMode,
  guardAiOutput,
} from "./output-guard";

export interface PersistAiTextOptions {
  scope?: "core" | "divination";
  sanitizeOptions?: SanitizeAiOutputOptions;
}

export interface StreamAiOutputResult {
  /** 通过检测且已 sanitize 的文本；撤回时为 null */
  text: string | null;
  retracted: boolean;
}

export function finalizeAiText(
  rawText: string,
  options: PersistAiTextOptions = {},
): StreamAiOutputResult {
  const scope = options.scope ?? "core";
  const guard = guardAiOutput(rawText);
  if (!guard.ok) {
    return { text: null, retracted: true };
  }
  const sanitized = sanitizeAiOutput(rawText, scope, options.sanitizeOptions);
  return {
    text: sanitized.cleaned || rawText || "(无内容)",
    retracted: false,
  };
}

/**
 * 流式结束后统一：输出合规检测 → 语气 sanitize
 * hard 命中时发 SSE retract，不写库。
 */
export function finalizeStreamedAiText(
  controller: ReadableStreamDefaultController<Uint8Array>,
  rawText: string,
  options: PersistAiTextOptions = {},
): StreamAiOutputResult {
  const result = finalizeAiText(rawText, options);
  if (result.retracted) {
    const guard = guardAiOutput(rawText);
    if (!guard.ok) {
      safeEnqueue(controller, frame("retract", buildAssistantRetractPayload(guard.result)));
    }
    return result;
  }
  return result;
}

/**
 * buffer 模式：检测通过后才 enqueue token（强合规，无泄露窗口）
 */
export function enqueueBufferedTokens(
  controller: ReadableStreamDefaultController<Uint8Array>,
  rawText: string,
  options: PersistAiTextOptions = {},
): StreamAiOutputResult {
  if (getSafetyOutputMode() !== "buffer") {
    throw new Error("enqueueBufferedTokens requires SAFETY_OUTPUT_MODE=buffer");
  }
  return finalizeStreamedAiText(controller, rawText, options);
}

/** 非流式 API：检测失败返回 422 body */
export function guardAiOutputOrThrow(text: string): string {
  const guard = guardAiOutput(text);
  if (!guard.ok) {
    const err = new Error(guard.result.message) as Error & {
      status: number;
      body: Record<string, unknown>;
    };
    err.status = 422;
    err.body = {
      error: guard.result.message,
      code: guard.result.code,
      safetyLevel: guard.result.level,
      matched: guard.result.matched,
      retract: { scope: "assistant_turn" },
    };
    throw err;
  }
  return text;
}
