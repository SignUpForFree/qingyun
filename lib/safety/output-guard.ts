import {
  CONTENT_BLOCKED_CODE,
  type SafetyResult,
} from "@qingyun/content-safety";
import { getSafetyChecker } from "./adapter";

export type OutputGuardResult =
  | { ok: true }
  | { ok: false; result: SafetyResult };

export type SafetyOutputMode = "stream_then_retract" | "buffer";

export function getSafetyOutputMode(): SafetyOutputMode {
  const mode = process.env.SAFETY_OUTPUT_MODE?.trim();
  if (mode === "buffer") return "buffer";
  return "stream_then_retract";
}

export function shouldRetractUserMessageOnOutputBlock(): boolean {
  return process.env.SAFETY_RETRACT_USER_MESSAGE === "1";
}

export function guardAiOutput(text: string): OutputGuardResult {
  const result = getSafetyChecker().classifyOutput(text);
  if (result.level === "hard") {
    return { ok: false, result };
  }
  return { ok: true };
}

export interface SseRetractPayload {
  code: typeof CONTENT_BLOCKED_CODE;
  message: string;
  scope: "assistant_turn";
  matched?: string[];
}

export function buildAssistantRetractPayload(result: SafetyResult): SseRetractPayload {
  return {
    code: CONTENT_BLOCKED_CODE,
    message: result.message,
    scope: "assistant_turn",
    matched: result.matched,
  };
}
