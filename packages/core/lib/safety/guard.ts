import { NextResponse } from "next/server";
import { type SafetyResult } from "@qingyun/content-safety";
import { classifySafety } from "./sensitive";
import { checkHardBlock, type ContentBlockedBody } from "./guard-result";

export type { ContentBlockedBody };

/**
 * Route 入口共享 guard：检测一组用户文本，命中 hard 立即返回 400
 */
export function guardTexts(
  texts: Record<string, string | null | undefined>,
): NextResponse | null {
  const body = checkHardBlock(texts);
  return body ? NextResponse.json(body, { status: 400 }) : null;
}

export function softCheck(
  texts: Record<string, string | null | undefined>,
): SafetyResult | null {
  for (const [, text] of Object.entries(texts)) {
    if (!text) continue;
    const r = classifySafety(text);
    if (r.level === "soft") return r;
  }
  return null;
}
