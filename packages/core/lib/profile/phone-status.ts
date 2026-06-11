import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { phoneBind } from "@/lib/db/schema";

/**
 * 手机绑定状态（脱敏），供 /me/settings 与 /me/phone 客户端拉取。
 * 业务逻辑共用，框架层（Next route / Hono）只负责解析 userId。
 */

/** "+8613812345678" → "+86 138****5678"；非法/过短返回掩码占位。 */
export function maskPhone(e164: string): string {
  if (e164.length < 7) return "***";
  const tail = e164.slice(-4);
  const match = /^(\+\d{1,3})(\d+)$/.exec(e164);
  if (!match) return `***${tail}`;
  const cc = match[1];
  const body = match[2];
  if (body.length <= 4) return `${cc} ****`;
  const head = body.slice(0, body.length - 8 > 0 ? 3 : Math.max(body.length - 4, 0));
  return `${cc} ${head}****${tail}`;
}

/** 返回脱敏手机号；未绑定或异常返回 null（不抛，纯展示用）。 */
export async function getMaskedPhone(userId: string): Promise<string | null> {
  try {
    const db = getDb();
    const rows = await db
      .select({ phone: phoneBind.phone_e164 })
      .from(phoneBind)
      .where(eq(phoneBind.user_id, userId))
      .limit(1);
    const phone = rows[0]?.phone;
    return phone ? maskPhone(phone) : null;
  } catch (e: unknown) {
    console.error("[phone-status] lookup failed", e);
    return null;
  }
}
