import { Hono } from "hono";
import { z } from "zod";
import {
  listProfiles,
  createProfile,
  updateProfile,
  deleteProfile,
  ProfileNotFoundError,
  CannotDeleteDefaultProfileError,
} from "@/lib/profile/repository";
import { handleProfileOnboardingForm } from "@/lib/profile/handlers/onboarding-form";
import { requireAuth } from "../auth.js";

/**
 * 多档案 CRUD（平移自 app/api/me/profiles 与 [id]）。
 * 整组强制登录；业务逻辑全部复用 @qingyun/core 的 profile repository。
 */
export const profiles = new Hono<{ Variables: { userId: string } }>();
profiles.use("*", requireAuth);

const CreateBody = z.object({
  nickname: z.string().min(1).max(40),
  avatar_url: z.string().url().optional(),
  gender: z.enum(["male", "female", "other"]),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "birth_date 必须是 YYYY-MM-DD"),
  birth_time: z.string().regex(/^\d{2}:\d{2}$/, "birth_time 必须是 HH:mm"),
  birth_calendar: z.enum(["solar", "lunar"]).optional(),
  birth_is_leap_month: z.boolean().optional(),
  birth_place: z.string().min(1).max(80),
  current_address: z.string().max(80).optional(),
});

const UpdateBody = z.object({
  nickname: z.string().min(1).max(40).optional(),
  avatar_url: z.string().url().optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "birth_date 必须是 YYYY-MM-DD").optional(),
  birth_time: z.string().regex(/^\d{2}:\d{2}$/, "birth_time 必须是 HH:mm").optional(),
  birth_calendar: z.enum(["solar", "lunar"]).optional(),
  birth_is_leap_month: z.boolean().optional(),
  birth_place: z.string().min(1).max(80).optional(),
  current_address: z.string().max(80).optional(),
  is_default: z.literal(true).optional(),
});

profiles.get("/", async (c) => {
  const data = await listProfiles(c.get("userId"));
  return c.json({ data });
});

// 编辑档案预填（静态段，注册在 /:id 之前避免冲突）
profiles.get("/form", (c) => handleProfileOnboardingForm(c.req.raw, c.get("userId")));

profiles.post("/", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = CreateBody.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "validation", issues: parsed.error.issues }, 400);
  }
  const created = await createProfile(c.get("userId"), parsed.data);
  return c.json({ data: created }, 201);
});

profiles.put("/:id", async (c) => {
  const json = await c.req.json().catch(() => null);
  if (json === null) return c.json({ error: "invalid_json" }, 400);
  const parsed = UpdateBody.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "validation", issues: parsed.error.issues }, 400);
  }
  try {
    const updated = await updateProfile(c.get("userId"), c.req.param("id"), parsed.data);
    return c.json({ data: updated });
  } catch (e) {
    if (e instanceof ProfileNotFoundError) return c.text("not found", 404);
    throw e;
  }
});

profiles.delete("/:id", async (c) => {
  try {
    await deleteProfile(c.get("userId"), c.req.param("id"));
    return c.body(null, 204);
  } catch (e) {
    if (e instanceof ProfileNotFoundError) return c.text("not found", 404);
    if (e instanceof CannotDeleteDefaultProfileError) {
      return c.json({ error: "cannot_delete_default_profile", message: e.message }, 400);
    }
    throw e;
  }
});
