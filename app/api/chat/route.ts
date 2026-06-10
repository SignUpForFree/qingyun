import { ensureUserId } from "@/lib/auth/session";
import {
  buildChatStream,
  parseIntentQuery,
  prepareChatTurn,
} from "@/lib/chat/turn";

/**
 * POST /api/chat — SSE 6 事件流式对话端点 (M2.15)
 *
 * Body：{ conversationId?: string|null, text: string (1-2000) }
 * Query：?intent=divination|dream|bazi|meihua|chat 强制覆盖分类器（用于按钮回流）
 *
 * 核心逻辑收敛在 @qingyun/core lib/chat/turn（Next 与独立后端共用）：
 *   prepareChatTurn（校验/安全/限流/ensure conv/写 user msg）→ buildChatStream（SSE）。
 *
 * SSE 6 events：meta / token / card / progress / done / error
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return jsonError("请求体不是合法 JSON", 400);
    }

    const userId = await ensureUserId();
    const overrideIntent = parseIntentQuery(new URL(req.url).searchParams.get("intent"));
    const prep = await prepareChatTurn(userId, raw, overrideIntent);
    if (!prep.ok) {
      return new Response(JSON.stringify(prep.body), {
        status: prep.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { stream, headers } = buildChatStream(prep);
    return new Response(stream, { headers });
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[/api/chat] unhandled", e);
    }
    const msg =
      process.env.NODE_ENV !== "production" && e instanceof Error
        ? e.message
        : "服务暂时不可用，请稍后再试";
    return jsonError(msg, 500);
  }
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
