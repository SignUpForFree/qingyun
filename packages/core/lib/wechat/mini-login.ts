import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { profiles, users, wechatBind } from "@/lib/db/schema";
import type { code2Session } from "./mini-program";

type Session = Awaited<ReturnType<typeof code2Session>>;

/**
 * 小程序登录的账号合并/建号逻辑（code2Session 由调用方完成）。
 * 从 app/api/auth/wechat-mini 抽出，H5 与独立后端共用。
 *
 * 合并优先级：unionid（合 H5 老账号）> openid。命中 → 刷新昵称头像；未命中 → 建新用户。
 */
export async function wechatMiniLogin(
  session: Session,
  opts: { nickname?: string; avatarUrl?: string },
): Promise<{ userId: string; isNew: boolean }> {
  const db = getDb();
  const now = new Date().toISOString();
  const { nickname, avatarUrl } = opts;

  let userId: string | null = null;

  if (session.unionid) {
    const byUnion = await db
      .select()
      .from(wechatBind)
      .where(eq(wechatBind.unionid, session.unionid))
      .limit(1);
    if (byUnion[0]) userId = byUnion[0].user_id;
  }
  if (!userId) {
    const byOpenid = await db
      .select()
      .from(wechatBind)
      .where(eq(wechatBind.openid, session.openid))
      .limit(1);
    if (byOpenid[0]) userId = byOpenid[0].user_id;
  }

  if (userId) {
    const updates: Record<string, unknown> = { last_synced_at: now };
    if (nickname) updates.nickname = nickname;
    if (avatarUrl) updates.avatar_url = avatarUrl;
    if (session.unionid) updates.unionid = session.unionid;
    await db.update(wechatBind).set(updates).where(eq(wechatBind.user_id, userId));
    await db
      .update(users)
      .set({ privacy_accepted_at: now })
      .where(and(eq(users.id, userId), isNull(users.privacy_accepted_at)));
    return { userId, isNew: false };
  }

  const freshId = crypto.randomUUID();
  db.transaction((tx) => {
    tx.insert(users)
      .values({ id: freshId, created_at: now, updated_at: now, privacy_accepted_at: now })
      .run();
    tx.insert(wechatBind)
      .values({
        user_id: freshId,
        openid: session.openid,
        unionid: session.unionid,
        nickname: nickname ?? null,
        avatar_url: avatarUrl || null,
        raw_userinfo: JSON.stringify({
          from: "wechat-mini",
          session_key_len: session.session_key.length,
        }),
        bound_at: now,
        last_synced_at: now,
      })
      .run();
    tx.insert(profiles)
      .values({
        id: crypto.randomUUID(),
        user_id: freshId,
        is_default: true,
        nickname: nickname || "我自己",
        avatar_url: avatarUrl || null,
        gender: "other",
        birth_date: "1990-01-01",
        birth_time: "12:00",
        birth_calendar: "solar",
        birth_place: "未填",
        created_at: now,
        updated_at: now,
      })
      .run();
  });
  return { userId: freshId, isNew: true };
}
