import { z } from "zod";
import { ensureUserId } from "@/lib/auth/session";
import {
  setConversationProfile,
  ProfileOrConversationMissingError,
} from "@/lib/chat/conversations-repo";

export const runtime = "nodejs";

/**
 * /api/chat/set-profile — profile_picker 选档案后落库 (M2.29, spec §4.6)
 *
 * 校验 + 落库逻辑收敛到 @qingyun/core 的 conversations-repo。
 */

const bodySchema = z.object({
  conversationId: z.string().min(1),
  profileId: z.string().min(1),
});

export async function POST(req: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return jsonError("请求体不是合法 JSON", 400);
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "校验失败", 400);
  }
  const { conversationId, profileId } = parsed.data;
  const userId = await ensureUserId();

  try {
    await setConversationProfile(userId, conversationId, profileId);
    return Response.json({ ok: true, conversationId, profileId });
  } catch (e) {
    if (e instanceof ProfileOrConversationMissingError) return jsonError(e.message, 404);
    throw e;
  }
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
