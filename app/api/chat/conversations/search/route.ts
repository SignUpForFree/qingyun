import { z } from "zod";
import { ensureUserId } from "@/lib/auth/session";
import { searchConversations, SearchQueryError } from "@/lib/chat/conversations-repo";

export const runtime = "nodejs";

/**
 * /api/chat/conversations/search — 会话全文搜索 (M2.22, spec §4.6)
 *
 * 搜索逻辑（FTS5 trigram + LIKE 兜底）收敛到 @qingyun/core 的 conversations-repo。
 */

const querySchema = z.object({
  q: z.string().trim().min(2).max(60),
});

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ q: url.searchParams.get("q") ?? "" });
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "请输入 2 字以上关键词", 400);
  }
  const { q } = parsed.data;
  const userId = await ensureUserId();

  try {
    const items = searchConversations(userId, q);
    return Response.json({ items, q, count: items.length });
  } catch (e) {
    if (e instanceof SearchQueryError) return jsonError(e.message, 400);
    throw e;
  }
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
