import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages, profiles } from "@/lib/db/schema";

/**
 * 会话列表 / 搜索 / 创建 / 删除 / 设档案 的数据逻辑。
 *
 * 从 app/api/chat/conversations 等路由抽出，H5（app/api）与独立后端（apps/api）共用，
 * 避免 drizzle 查询逻辑漂移，也让 apps/api 不必直接依赖 drizzle-orm。
 */

export type ConversationIntent = "chat" | "divination" | "dream" | "bazi" | "meihua";

export interface ConversationListItem {
  id: string;
  title: string;
  preview: string;
  lastIntent: string | null;
  lastMessageAt: string | null;
  group: "today" | "yesterday" | "7days" | "older";
}

interface ConversationRow {
  id: string;
  title: string;
  summary: string | null;
  last_intent: string | null;
  last_message_at: string | null;
  created_at: string | null;
}

function groupByDate(iso: string | null): ConversationListItem["group"] {
  if (!iso) return "older";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "older";
  const dayDiff = Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
  if (dayDiff <= 0) return "today";
  if (dayDiff === 1) return "yesterday";
  if (dayDiff <= 7) return "7days";
  return "older";
}

export async function listConversations(
  userId: string,
  opts: { limit: number; offset: number; intent?: ConversationIntent },
): Promise<{ items: ConversationListItem[]; limit: number; offset: number; hasMore: boolean }> {
  const db = getDb();
  const { limit, offset, intent } = opts;
  const where = intent
    ? and(eq(conversations.user_id, userId), eq(conversations.last_intent, intent))
    : eq(conversations.user_id, userId);

  const rows: ConversationRow[] = await db
    .select({
      id: conversations.id,
      title: conversations.title,
      summary: conversations.summary,
      last_intent: conversations.last_intent,
      last_message_at: conversations.last_message_at,
      created_at: conversations.created_at,
    })
    .from(conversations)
    .where(where)
    .orderBy(desc(conversations.last_message_at), desc(conversations.created_at))
    .limit(limit)
    .offset(offset);

  const needPreviewIds = rows.filter((r) => !r.summary).map((r) => r.id);
  const previews = new Map<string, string>();
  if (needPreviewIds.length > 0) {
    const previewRows = await db
      .select({
        conversation_id: messages.conversation_id,
        content: messages.content,
        created_at: messages.created_at,
      })
      .from(messages)
      .where(
        and(
          eq(messages.role, "user"),
          sql`${messages.conversation_id} IN (${sql.join(
            needPreviewIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        ),
      )
      .orderBy(messages.created_at);
    for (const m of previewRows) {
      if (!previews.has(m.conversation_id)) previews.set(m.conversation_id, m.content);
    }
  }

  const items: ConversationListItem[] = rows.map((r) => {
    const previewSrc = r.summary || previews.get(r.id) || "";
    return {
      id: r.id,
      title: r.title,
      preview: previewSrc.slice(0, 30),
      lastIntent: r.last_intent,
      lastMessageAt: r.last_message_at,
      group: groupByDate(r.last_message_at ?? r.created_at),
    };
  });

  return { items, limit, offset, hasMore: items.length === limit };
}

export async function createConversation(
  userId: string,
  data: { title?: string; intent?: ConversationIntent },
): Promise<{ id: string; title: string }> {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const title = data.title ?? "新对话";
  await db.insert(conversations).values({
    id,
    user_id: userId,
    title,
    last_intent: data.intent ?? null,
    last_message_at: now,
  });
  return { id, title };
}

export class ConversationNotOwnedError extends Error {
  constructor() {
    super("会话不存在或无权操作");
    this.name = "ConversationNotOwnedError";
  }
}

export async function deleteConversation(userId: string, id: string): Promise<void> {
  const db = getDb();
  const owned = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.user_id, userId)))
    .limit(1);
  if (!owned[0]) throw new ConversationNotOwnedError();
  await db.delete(conversations).where(eq(conversations.id, id));
}

export interface SearchHitItem {
  id: string;
  title: string;
  lastMessageAt: string | null;
  snippet: string;
}

export class SearchQueryError extends Error {
  constructor() {
    super("搜索关键词非法（含特殊字符）");
    this.name = "SearchQueryError";
  }
}

interface SearchRow {
  id: string;
  title: string;
  last_message_at: string | null;
  snippet: string | null;
}

export function searchConversations(userId: string, q: string): SearchHitItem[] {
  const db = getDb();
  const useFts = q.length >= 3;
  const stmt = useFts
    ? `
    SELECT DISTINCT
      c.id AS id, c.title AS title, c.last_message_at AS last_message_at,
      snippet(messages_fts, 0, '<b>', '</b>', '...', 8) AS snippet
    FROM conversations c
    JOIN messages m ON m.conversation_id = c.id
    JOIN messages_fts ON messages_fts.rowid = m.rowid
    WHERE c.user_id = ? AND messages_fts MATCH ?
    ORDER BY c.last_message_at DESC LIMIT 20`
    : `
    SELECT DISTINCT
      c.id AS id, c.title AS title, c.last_message_at AS last_message_at,
      substr(m.content, max(1, instr(m.content, ?) - 8), 64) AS snippet
    FROM conversations c
    JOIN messages m ON m.conversation_id = c.id
    WHERE c.user_id = ? AND (m.content LIKE ? OR c.title LIKE ?)
    ORDER BY c.last_message_at DESC LIMIT 20`;

  let hits: SearchRow[];
  try {
    if (useFts) {
      hits = db.$client.prepare(stmt).all(userId, q) as SearchRow[];
    } else {
      const like = `%${q}%`;
      hits = db.$client.prepare(stmt).all(q, userId, like, like) as SearchRow[];
    }
  } catch {
    throw new SearchQueryError();
  }
  return hits.map((h) => ({
    id: h.id,
    title: h.title,
    lastMessageAt: h.last_message_at,
    snippet: h.snippet ?? "",
  }));
}

export class ProfileOrConversationMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileOrConversationMissingError";
  }
}

/**
 * 非流式 chat（/api/chat/sync）的落库前置：校验/创建会话 + 写 user message + 更新会话时间。
 * 返回最终 conversationId。会话不归属当前用户 → ConversationNotOwnedError。
 */
export async function prepareSyncTurn(
  userId: string,
  incomingConvId: string | null | undefined,
  text: string,
  intent: ConversationIntent,
): Promise<string> {
  const db = getDb();
  let convId = incomingConvId ?? null;
  if (convId) {
    const owned = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.user_id, userId)))
      .limit(1);
    if (!owned[0]) throw new ConversationNotOwnedError();
  } else {
    const [created] = await db
      .insert(conversations)
      .values({ user_id: userId, profile_id: null, title: text.slice(0, 10) })
      .returning({ id: conversations.id });
    convId = created?.id ?? null;
    if (!convId) throw new Error("创建会话失败");
  }

  await db.insert(messages).values({
    conversation_id: convId,
    role: "user",
    content: text,
    intent,
  });
  await db
    .update(conversations)
    .set({ last_intent: intent, last_message_at: new Date().toISOString() })
    .where(eq(conversations.id, convId));

  return convId;
}

export async function setConversationProfile(
  userId: string,
  conversationId: string,
  profileId: string,
): Promise<void> {
  const db = getDb();
  const [conv] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.user_id, userId)))
    .limit(1);
  if (!conv) throw new ProfileOrConversationMissingError("会话不存在");

  const [prof] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.id, profileId), eq(profiles.user_id, userId)))
    .limit(1);
  if (!prof) throw new ProfileOrConversationMissingError("档案不存在或无权限");

  await db
    .update(conversations)
    .set({ profile_id: profileId })
    .where(eq(conversations.id, conversationId));
}
