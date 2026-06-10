import { NextResponse } from "next/server";
import {
  CONTENT_BLOCKED_CODE,
  type SafetyResult,
} from "@qingyun/content-safety";
import { classifySafety } from "./sensitive";

export interface ContentBlockedBody {
  error: string;
  code: typeof CONTENT_BLOCKED_CODE;
  safetyLevel: "hard";
  matched: string[];
  retract: { scope: "user_turn" };
}

/**
 * Route 入口共享 guard：检测一组用户文本，命中 hard 立即返回 400
 */
export function guardTexts(
  texts: Record<string, string | null | undefined>,
): NextResponse | null {
  for (const [, text] of Object.entries(texts)) {
    if (!text) continue;
    const r = classifySafety(text);
    if (r.level === "hard") {
      const body: ContentBlockedBody = {
        error: r.message,
        code: CONTENT_BLOCKED_CODE,
        safetyLevel: "hard",
        matched: r.matched,
        retract: { scope: "user_turn" },
      };
      return NextResponse.json(body, { status: 400 });
    }
  }
  return null;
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
