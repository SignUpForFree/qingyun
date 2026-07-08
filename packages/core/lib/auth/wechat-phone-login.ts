import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  conversations,
  memoryPersona,
  phoneBind,
  profiles,
  subscriptions,
  users,
  wechatBind,
} from "@/lib/db/schema";
import { bindPhone } from "./phone-bind";

/**
 * 小程序 getPhoneNumber 换号后的账号策略：
 *   - 手机号未占用 → 绑到当前微信用户
 *   - 已是当前用户 → 直接成功
 *   - 已被其他账号绑定 → 登录到该账号，并尽量合并当前微信 openid
 */
export async function wechatPhoneLoginOrBind(
  currentUserId: string,
  phoneE164: string,
): Promise<{ userId: string; switchedAccount: boolean }> {
  const db = getDb();
  const [phoneRow] = await db
    .select()
    .from(phoneBind)
    .where(eq(phoneBind.phone_e164, phoneE164))
    .limit(1);

  if (!phoneRow) {
    await bindPhone(currentUserId, phoneE164);
    return { userId: currentUserId, switchedAccount: false };
  }

  if (phoneRow.user_id === currentUserId) {
    return { userId: currentUserId, switchedAccount: false };
  }

  const targetUserId = phoneRow.user_id;
  await mergeWechatBindToUser(currentUserId, targetUserId);
  await cleanupOrphanedTempUser(currentUserId);
  return { userId: targetUserId, switchedAccount: true };
}

/**
 * 小程序 wx.login 会给新设备/新用户先建一个临时账号（占位 profile，无手机号）。
 * 一旦手机号验证发现它其实是老账号的同一个人，wechat_bind 已经搬走了，这个
 * 临时账号就成了没有任何入口能再访问到的孤儿记录，长期攒着就是垃圾数据。
 *
 * 只在"确认这个临时账号里没有除占位档案外的任何数据"时才删除（cascade 会带走
 * profiles/conversations 等），避免误删用户在合并前已经产生的真实数据。
 */
async function cleanupOrphanedTempUser(userId: string): Promise<void> {
  const db = getDb();

  const realProfiles = db
    .select({ id: profiles.id })
    .from(profiles)
    .where(
      and(
        eq(profiles.user_id, userId),
        eq(profiles.gender, "other"),
        eq(profiles.birth_place, "未填"),
      ),
    )
    .all();
  const allProfiles = db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .all();
  // 允许存在的唯一情况：只有一条默认占位档案，且就是"未填"占位本身
  if (allProfiles.length > realProfiles.length) return;

  const [anyConversation] = db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.user_id, userId))
    .limit(1)
    .all();
  if (anyConversation) return;

  const [anySubscription] = db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.user_id, userId))
    .limit(1)
    .all();
  if (anySubscription) return;

  const [anyMemory] = db
    .select({ user_id: memoryPersona.user_id })
    .from(memoryPersona)
    .where(eq(memoryPersona.user_id, userId))
    .limit(1)
    .all();
  if (anyMemory) return;

  db.delete(users).where(eq(users.id, userId)).run();
}

/** 把小程序临时账号上的 wechat_bind 合并到手机号老账号 */
async function mergeWechatBindToUser(fromUserId: string, toUserId: string): Promise<void> {
  if (fromUserId === toUserId) return;

  const db = getDb();
  const [fromWx] = await db
    .select()
    .from(wechatBind)
    .where(eq(wechatBind.user_id, fromUserId))
    .limit(1);
  if (!fromWx) return;

  const [toWx] = await db
    .select()
    .from(wechatBind)
    .where(eq(wechatBind.user_id, toUserId))
    .limit(1);

  const now = new Date().toISOString();

  db.transaction((tx) => {
    if (!toWx) {
      tx.delete(wechatBind).where(eq(wechatBind.user_id, fromUserId)).run();
      tx.insert(wechatBind)
        .values({
          user_id: toUserId,
          openid: fromWx.openid,
          unionid: fromWx.unionid,
          nickname: fromWx.nickname,
          avatar_url: fromWx.avatar_url,
          raw_userinfo: fromWx.raw_userinfo,
          bound_at: fromWx.bound_at,
          last_synced_at: now,
        })
        .run();
      return;
    }

    tx.delete(wechatBind).where(eq(wechatBind.user_id, fromUserId)).run();
    if (fromWx.unionid && !toWx.unionid) {
      tx.update(wechatBind)
        .set({ unionid: fromWx.unionid, last_synced_at: now })
        .where(eq(wechatBind.user_id, toUserId))
        .run();
    }
  });
}
