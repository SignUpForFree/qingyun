import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { phoneBind } from "@/lib/db/schema";
import { ensureUserWithPlaceholderProfile } from "./ensure-placeholder-profile";

/**
 * 手机号绑定 / 登录的数据逻辑（OTP 校验由调用方完成）。
 * 从 app/api/me/phone/change 与 app/api/auth/phone/verify 抽出，H5 与后端共用。
 */

export class PhoneAlreadyBoundError extends Error {
  constructor() {
    super("phone_already_bound");
    this.name = "PhoneAlreadyBoundError";
  }
}

/** 登录态下绑定/换绑手机号（upsert by user_id）。被他人占用 → PhoneAlreadyBoundError。 */
export async function bindPhone(userId: string, phone: string): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  try {
    const [existing] = await db
      .select()
      .from(phoneBind)
      .where(eq(phoneBind.user_id, userId))
      .limit(1);
    if (existing) {
      await db
        .update(phoneBind)
        .set({ phone_e164: phone, last_changed_at: now })
        .where(eq(phoneBind.user_id, userId));
    } else {
      await db.insert(phoneBind).values({ user_id: userId, phone_e164: phone, bound_at: now });
    }
  } catch (e) {
    if (e instanceof Error && /UNIQUE|constraint/i.test(e.message)) {
      throw new PhoneAlreadyBoundError();
    }
    throw e;
  }
}

/** 登录前验码成功后：已绑过 → 直接登录；未绑 → 建新用户 + 绑号。返回 userId + isNew。 */
export async function loginByPhone(phone: string): Promise<{ userId: string; isNew: boolean }> {
  const db = getDb();
  const existing = await db
    .select({ user_id: phoneBind.user_id })
    .from(phoneBind)
    .where(eq(phoneBind.phone_e164, phone))
    .limit(1);

  if (existing.length > 0 && existing[0]) {
    const userId = existing[0].user_id;
    ensureUserWithPlaceholderProfile(userId);
    return { userId, isNew: false };
  }

  const userId = crypto.randomUUID();
  ensureUserWithPlaceholderProfile(userId);
  await db.insert(phoneBind).values({
    user_id: userId,
    phone_e164: phone,
    bound_at: new Date().toISOString(),
  });
  return { userId, isNew: true };
}
