import { NextResponse } from "next/server";
import { requireUserId, UnauthenticatedError } from "@/lib/auth/session";
import {
  AVATAR_ALLOWED_MIME,
  AVATAR_MAX_BYTES,
  AvatarProfileNotFoundError,
  NoProfileError,
  saveAvatarForUser,
} from "@/lib/profile/avatar-store";

/**
 * POST /api/me/avatar — 上传当前用户的头像
 *
 * 接受 multipart/form-data，字段：
 *   file: image/jpeg|png|webp，<= 256 KB
 *   profile_id: 可选，目标档案 id（默认默认档）
 *
 * 客户端建议先 canvas resize 到 256×256 cover + jpeg q=0.85，<30KB。
 * 服务端校验 mime/size，落盘 + DB 更新收敛在 lib/profile/avatar-store。
 * 返回 { url, profile_id }。url 形如 "/api/avatar/<hash>.jpg"，公开可访问。
 */
export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (e) {
    if (e instanceof UnauthenticatedError) {
      return new NextResponse("unauthorized", { status: 401 });
    }
    throw e;
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "invalid_form" }, { status: 400 });
  }
  const file = form.get("file");
  const profileIdRaw = form.get("profile_id");
  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "missing_file" }, { status: 400 });
  }
  if (!AVATAR_ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: "invalid_mime" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "empty_file" }, { status: 400 });
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return NextResponse.json(
      { error: "file_too_large", limit: AVATAR_MAX_BYTES },
      { status: 400 },
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  try {
    const { url, profileId } = await saveAvatarForUser(
      userId,
      buf,
      file.type,
      typeof profileIdRaw === "string" ? profileIdRaw : null,
    );
    return NextResponse.json({ url, profile_id: profileId });
  } catch (e) {
    if (e instanceof NoProfileError) {
      return NextResponse.json({ error: "no_profile" }, { status: 400 });
    }
    if (e instanceof AvatarProfileNotFoundError) {
      return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
    }
    throw e;
  }
}
