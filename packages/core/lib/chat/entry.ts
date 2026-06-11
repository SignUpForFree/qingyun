import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages, profiles, type Message } from "@/lib/db/schema";
import { findLatestConversationId } from "@/lib/chat/resolve-entry";

/**
 * /chat 入口数据（平移自 app/chat/page.tsx 的 RSC 直读）：
 *   - 无显式 cid 且非 forceNew → 续最近一次会话
 *   - 校验会话归属（防越权）→ 拉初始消息
 *   - 默认档昵称/头像（user 气泡左侧）
 *
 * 供 Next 与独立后端共用；userId 由框架层解析后传入。
 */

export type ChatEntryMessage = Pick<
  Message,
  "id" | "role" | "content" | "created_at"
> & { metadata?: string | null };

export interface ChatEntryResponse {
  conversationId: string | null;
  messages: ChatEntryMessage[];
  userAvatarUrl: string | null;
  userNickname: string;
}

const EMPTY_ENTRY: ChatEntryResponse = {
  conversationId: null,
  messages: [],
  userAvatarUrl: null,
  userNickname: "我",
};

export function emptyChatEntry(): ChatEntryResponse {
  return { ...EMPTY_ENTRY };
}

export async function resolveChatEntry(
  req: Request,
  userId: string,
): Promise<ChatEntryResponse> {
  const url = new URL(req.url);
  const cidRaw = url.searchParams.get("cid");
  const cid = cidRaw && cidRaw.length > 0 ? cidRaw : null;
  const forceNew = Boolean(url.searchParams.get("t"));

  const db = getDb();

  const defaultProfileRow = await db
    .select({ nickname: profiles.nickname, avatar_url: profiles.avatar_url })
    .from(profiles)
    .where(and(eq(profiles.user_id, userId), eq(profiles.is_default, true)))
    .limit(1);
  const userAvatarUrl = defaultProfileRow[0]?.avatar_url ?? null;
  const userNickname = defaultProfileRow[0]?.nickname ?? "我";

  let resolvedConvId: string | null = cid;
  if (!cid && !forceNew) {
    const latestId = await findLatestConversationId(userId);
    if (latestId) resolvedConvId = latestId;
  }

  let initialMessages: ChatEntryMessage[] = [];
  if (resolvedConvId) {
    const owned = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, resolvedConvId), eq(conversations.user_id, userId)))
      .limit(1);
    if (owned[0]) {
      initialMessages = await db
        .select({
          id: messages.id,
          role: messages.role,
          content: messages.content,
          created_at: messages.created_at,
          metadata: messages.metadata,
        })
        .from(messages)
        .where(eq(messages.conversation_id, resolvedConvId))
        .orderBy(asc(messages.created_at));
    } else {
      resolvedConvId = null;
    }
  }

  return { conversationId: resolvedConvId, messages: initialMessages, userAvatarUrl, userNickname };
}

/** 框架无关 handler：返回标准 JSON Response。 */
export async function handleChatEntry(
  req: Request,
  userId: string,
): Promise<Response> {
  return Response.json(await resolveChatEntry(req, userId));
}
