import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  users,
  profiles,
  phoneBind,
  wechatBind,
  conversations,
  messages,
  fortunesDaily,
  fortunesWeekly,
  fortunesMonthly,
} from "@/lib/db/schema";

/**
 * 账号级数据操作（PIPL 删除权 / 数据可携权）。
 * 从 app/api/me/account/* 抽出，H5 与独立后端共用。
 */

/** 注销：删 users 行，schema 上相关表 ON DELETE CASCADE 级联清理。 */
export function deleteAccount(userId: string): void {
  const db = getDb();
  db.delete(users).where(eq(users.id, userId)).run();
}

type WechatRow = {
  user_id: string;
  openid: string;
  unionid: string | null;
  nickname: string | null;
  avatar_url: string | null;
  raw_userinfo: string | null;
  bound_at: string;
  last_synced_at: string | null;
  last_oa_error: string | null;
};

function sanitizeWechat(row: WechatRow) {
  const { raw_userinfo: _r, ...rest } = row;
  return rest;
}

/** 导出当前用户全部可识别数据（脱敏 wechat raw_userinfo）。user 不存在 → null。 */
export async function exportAccount(userId: string): Promise<Record<string, unknown> | null> {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;

  const profilesRows = await db.select().from(profiles).where(eq(profiles.user_id, userId));
  const profileIds = profilesRows.map((p) => p.id);

  const [phoneRow] = await db
    .select()
    .from(phoneBind)
    .where(eq(phoneBind.user_id, userId))
    .limit(1);
  const [wechatRow] = await db
    .select()
    .from(wechatBind)
    .where(eq(wechatBind.user_id, userId))
    .limit(1);

  const conversationsRows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.user_id, userId));
  const conversationIds = conversationsRows.map((c) => c.id);

  const messagesRows = conversationIds.length
    ? await db.select().from(messages).where(inArray(messages.conversation_id, conversationIds))
    : [];

  const fortunesDailyRows = profileIds.length
    ? await db.select().from(fortunesDaily).where(inArray(fortunesDaily.profile_id, profileIds))
    : [];
  const fortunesWeeklyRows = profileIds.length
    ? await db.select().from(fortunesWeekly).where(inArray(fortunesWeekly.profile_id, profileIds))
    : [];
  const fortunesMonthlyRows = profileIds.length
    ? await db.select().from(fortunesMonthly).where(inArray(fortunesMonthly.profile_id, profileIds))
    : [];

  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: 2,
    user,
    phone: phoneRow ?? null,
    wechat: wechatRow ? sanitizeWechat(wechatRow as WechatRow) : null,
    profiles: profilesRows,
    fortunes: {
      daily: fortunesDailyRows,
      weekly: fortunesWeeklyRows,
      monthly: fortunesMonthlyRows,
    },
    conversations: conversationsRows,
    messages: messagesRows,
  };
}
