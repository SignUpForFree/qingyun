import { z } from "zod";
import { ensureUserId } from "@/lib/auth/session";
import { listConversations, createConversation } from "@/lib/chat/conversations-repo";

export const runtime = "nodejs";

/**
 * /api/chat/conversations — 历史抽屉数据源 (M2.21, spec §4.6)
 *
 * 查询/创建逻辑收敛到 @qingyun/core 的 conversations-repo，H5 与独立后端共用。
 */

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  intent: z.enum(["chat", "divination", "dream", "bazi", "meihua"]).optional(),
});

const postBodySchema = z
  .object({
    title: z.string().trim().max(60).optional(),
    intent: z.enum(["chat", "divination", "dream", "bazi", "meihua"]).optional(),
  })
  .optional();

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const parsed = listQuerySchema.safeParse({
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
    intent: url.searchParams.get("intent") ?? undefined,
  });
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "参数错误", 400);
  }
  const userId = await ensureUserId();
  const result = await listConversations(userId, parsed.data);
  return Response.json(result);
}

export async function POST(req: Request): Promise<Response> {
  let raw: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) raw = JSON.parse(text);
  } catch {
    return jsonError("请求体不是合法 JSON", 400);
  }

  const parsed = postBodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "校验失败", 400);
  }
  const userId = await ensureUserId();
  const created = await createConversation(userId, parsed.data ?? {});
  return Response.json(created, { status: 201 });
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
