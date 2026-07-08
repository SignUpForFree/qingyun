import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { phoneBind, users, wechatBind } from "@/lib/db/schema";
import { wechatPhoneLoginOrBind } from "./wechat-phone-login";

describe("wechatPhoneLoginOrBind", () => {
  beforeEach(() => {
    const db = getDb();
    db.delete(wechatBind).run();
    db.delete(phoneBind).run();
    db.delete(users).run();
  });

  function seedUser(id: string) {
    const db = getDb();
    const now = new Date().toISOString();
    db.insert(users).values({ id, created_at: now, updated_at: now }).run();
  }

  it("binds phone when unused", async () => {
    seedUser("u1");
    const result = await wechatPhoneLoginOrBind("u1", "+8613800138000");
    expect(result).toEqual({ userId: "u1", switchedAccount: false });
    const [row] = getDb()
      .select()
      .from(phoneBind)
      .where(eq(phoneBind.user_id, "u1"))
      .all();
    expect(row?.phone_e164).toBe("+8613800138000");
  });

  it("logs into existing phone account and merges wechat", async () => {
    seedUser("u-mini");
    seedUser("u-old");
    const now = new Date().toISOString();
    const db = getDb();
    db.insert(wechatBind)
      .values({
        user_id: "u-mini",
        openid: "openid-mini",
        bound_at: now,
      })
      .run();
    db.insert(phoneBind)
      .values({ user_id: "u-old", phone_e164: "+8613900139000", bound_at: now })
      .run();

    const result = await wechatPhoneLoginOrBind("u-mini", "+8613900139000");
    expect(result).toEqual({ userId: "u-old", switchedAccount: true });

    const wxRows = db.select().from(wechatBind).all();
    expect(wxRows).toHaveLength(1);
    expect(wxRows[0]?.user_id).toBe("u-old");
    expect(wxRows[0]?.openid).toBe("openid-mini");
  });
});
