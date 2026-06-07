import { and, asc, eq } from "drizzle-orm";
import { ChatWindow } from "./_components/ChatWindow";
import { findLatestConversationId } from "@/lib/chat/resolve-entry";
import { getCurrentUserId } from "@/lib/auth/session";
import { LoginGate } from "@/components/auth/LoginGate";
import { getDb } from "@/lib/db/client";
import { conversations, messages, profiles } from "@/lib/db/schema";
import type { DisplayMessage } from "./_components/MessageBubble";

/**
 * /chat 路由
 *
 * - /chat                     → 续最近会话或新对话（不自动开场）
 * - /chat?intent=divination   → 续最近会话 + 在同会话内 auto-send 开场触发功能
 * - /chat?t=xxx               → 强制新对话（历史抽屉）
 * - /chat?cid=xxx             → 指定会话
 * - /chat?initial=xxx         → 自定义首条 auto-send
 */
export const dynamic = "force-dynamic";

const VALID_INTENTS = new Set(["divination", "dream", "bazi", "meihua"]);

interface PageProps {
  searchParams: Promise<{
    cid?: string;
    initial?: string;
    intent?: string;
    t?: string;
    open?: string;
    prefill?: string;
  }>;
}

export default async function ChatPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const cid = sp.cid && sp.cid.length > 0 ? sp.cid : null;
  const initial = sp.initial;
  const intent = sp.intent && VALID_INTENTS.has(sp.intent)
    ? (sp.intent as "divination" | "dream" | "bazi" | "meihua")
    : null;
  const forceNew = Boolean(sp.t);
  const openHistory = sp.open === "history";
  const prefill = sp.prefill && sp.prefill.length > 0 ? sp.prefill : undefined;

  /** 首页四卡：续历史后在同一会话里触发开场（底栏 /chat 无 intent 则不触发） */
  const openingIntent =
    intent && !initial && !prefill && !forceNew ? intent : null;

  let initialMessages: DisplayMessage[] = [];
  let resolvedConvId: string | null = cid;

  const userId = await getCurrentUserId();
  const isDev = process.env.NODE_ENV !== "production";

  if (!userId && !isDev) {
    return <LoginGate />;
  }

  // 无显式 cid 时续最近一次会话（intent 开场也写进该会话）
  if (!cid && !forceNew && userId) {
    const latestId = await findLatestConversationId(userId);
    if (latestId) resolvedConvId = latestId;
  }

  const db = getDb();
  let userAvatarUrl: string | null = null;
  let userNickname = "我";
  if (userId) {
    const defaultProfileRow = await db
      .select({ nickname: profiles.nickname, avatar_url: profiles.avatar_url })
      .from(profiles)
      .where(and(eq(profiles.user_id, userId), eq(profiles.is_default, true)))
      .limit(1);
    userAvatarUrl = defaultProfileRow[0]?.avatar_url ?? null;
    userNickname = defaultProfileRow[0]?.nickname ?? "我";
  }

  if (resolvedConvId && userId) {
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

  return (
    <>
      <ChatWindow
        key={`${resolvedConvId ?? "new"}:${openingIntent ?? ""}`}
        conversationId={resolvedConvId}
        initialMessages={initialMessages}
        autoSendText={initial}
        openingIntent={openingIntent}
        openHistoryOnMount={openHistory}
        prefillText={prefill}
        userAvatarUrl={userAvatarUrl}
        userNickname={userNickname}
        needsDevBootstrap={isDev}
      />
    </>
  );
}
