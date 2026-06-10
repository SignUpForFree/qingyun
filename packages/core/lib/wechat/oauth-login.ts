import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { users, wechatBind, profiles } from "@/lib/db/schema";
import type { UserinfoResp } from "./oauth";

/**
 * 微信网页 OAuth 回调的账号 upsert（从 app/api/auth/wechat/callback 抽出）。
 *
 * 已绑过 openid → 老用户路径（同步昵称/头像，回填 privacy_accepted_at）；
 * 未绑 → 事务建 users + wechat_bind + 默认 profile。返回 userId + isFirstTime。
 */
export async function wechatOAuthLogin(
  info: UserinfoResp,
): Promise<{ userId: string; isFirstTime: boolean }> {
  const db = getDb();
  const now = new Date().toISOString();

  const existing = await db
    .select()
    .from(wechatBind)
    .where(eq(wechatBind.openid, info.openid))
    .limit(1);

  if (existing[0]) {
    const userId = existing[0].user_id;
    await db
      .update(wechatBind)
      .set({ nickname: info.nickname, avatar_url: info.headimgurl, last_synced_at: now })
      .where(eq(wechatBind.user_id, userId));
    await db
      .update(users)
      .set({ privacy_accepted_at: now })
      .where(and(eq(users.id, userId), isNull(users.privacy_accepted_at)));
    return { userId, isFirstTime: false };
  }

  const userId = crypto.randomUUID();
  db.transaction((tx) => {
    tx.insert(users)
      .values({ id: userId, created_at: now, updated_at: now, privacy_accepted_at: now })
      .run();
    tx.insert(wechatBind)
      .values({
        user_id: userId,
        openid: info.openid,
        unionid: info.unionid,
        nickname: info.nickname,
        avatar_url: info.headimgurl,
        raw_userinfo: JSON.stringify(info),
        bound_at: now,
        last_synced_at: now,
      })
      .run();
    tx.insert(profiles)
      .values({
        id: crypto.randomUUID(),
        user_id: userId,
        is_default: true,
        nickname: info.nickname,
        avatar_url: info.headimgurl,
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
  return { userId, isFirstTime: true };
}
