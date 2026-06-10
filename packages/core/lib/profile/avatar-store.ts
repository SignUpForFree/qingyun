import { createHash } from "node:crypto";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";

/**
 * 头像存储（落盘 hash 命名 + DB profile.avatar_url 更新）与读取。
 * 从 app/api/me/avatar 与 app/api/avatar/[file] 抽出，H5 与独立后端共用。
 *
 * 注意：拆分部署下 api/web 两容器必须共享同一卷，并用 AVATAR_STORAGE_ROOT 指向它，
 * 否则 web 上传的头像 api 读不到（反之亦然）。
 */

export const AVATAR_MAX_BYTES = 256 * 1024;
export const AVATAR_ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const FILE_RE = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function avatarStorageRoot(): string {
  return (
    process.env.AVATAR_STORAGE_ROOT ?? path.join(process.cwd(), "data", "uploads", "avatars")
  );
}

function extFromMime(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "bin";
}

export class NoProfileError extends Error {
  constructor() {
    super("no_profile");
    this.name = "NoProfileError";
  }
}
export class AvatarProfileNotFoundError extends Error {
  constructor() {
    super("profile_not_found");
    this.name = "AvatarProfileNotFoundError";
  }
}

/** 落盘 + 更新目标 profile.avatar_url。返回公开 url 与 profileId。 */
export async function saveAvatarForUser(
  userId: string,
  buf: Buffer,
  mime: string,
  profileIdRaw?: string | null,
): Promise<{ url: string; profileId: string }> {
  const hash = createHash("sha256").update(buf).digest("hex");
  const filename = `${hash}.${extFromMime(mime)}`;
  const root = avatarStorageRoot();
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, filename), buf);
  const url = `/api/avatar/${filename}`;

  const db = getDb();
  const list = await db.select().from(profiles).where(eq(profiles.user_id, userId));
  const targetId =
    profileIdRaw && profileIdRaw.length > 0
      ? profileIdRaw
      : (list.find((p) => p.is_default)?.id ?? list[0]?.id);
  if (!targetId) throw new NoProfileError();
  if (!list.find((p) => p.id === targetId)) throw new AvatarProfileNotFoundError();

  await db
    .update(profiles)
    .set({ avatar_url: url, updated_at: new Date().toISOString() })
    .where(eq(profiles.id, targetId));
  return { url, profileId: targetId };
}

export interface AvatarFile {
  bytes: Buffer;
  contentType: string;
}

/** 读取一个 hash 命名头像；非法文件名/路径穿越/不存在 → null。 */
export async function readAvatarFile(file: string): Promise<AvatarFile | null> {
  if (!FILE_RE.test(file)) return null;
  const root = avatarStorageRoot();
  const fullPath = path.join(root, file);
  const rel = path.relative(root, fullPath);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  try {
    await stat(fullPath);
  } catch {
    return null;
  }
  const bytes = await readFile(fullPath);
  const ext = file.split(".").pop()!;
  return { bytes, contentType: MIME_BY_EXT[ext] ?? "application/octet-stream" };
}
