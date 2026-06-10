import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";
import { classifySafety } from "./sensitive";

export interface ContentBlockedBody {
  error: string;
  code: typeof CONTENT_BLOCKED_CODE;
  safetyLevel: "hard";
  matched: string[];
  retract: { scope: "user_turn" };
}

/**
 * 框架无关的 hard 拦截检测：命中返回拦截 body（HTTP 400 用），否则 null。
 *
 * 单独成文件（不 import next/server），让 Hono 后端也能复用；Next 侧 guard.ts 的
 * guardTexts 在此基础上包一层 NextResponse.json(body, 400)。
 */
export function checkHardBlock(
  texts: Record<string, string | null | undefined>,
): ContentBlockedBody | null {
  for (const [, text] of Object.entries(texts)) {
    if (!text) continue;
    const r = classifySafety(text);
    if (r.level === "hard") {
      return {
        error: r.message,
        code: CONTENT_BLOCKED_CODE,
        safetyLevel: "hard",
        matched: r.matched,
        retract: { scope: "user_turn" },
      };
    }
  }
  return null;
}
