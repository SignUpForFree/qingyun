import { NextResponse } from "next/server";
import { readAvatarFile } from "@/lib/profile/avatar-store";

/**
 * GET /api/avatar/[file] — public 头像静态 serve
 *
 * file 必须是 hash + 已知扩展名形态（防遍历），缓存 1 年（hash 命名内容不变）。
 * middleware 已放行 /api/avatar/。落盘/读取逻辑收敛在 lib/profile/avatar-store。
 */
export const runtime = "nodejs";

interface Params {
  params: Promise<{ file: string }>;
}

export async function GET(_req: Request, { params }: Params): Promise<Response> {
  const { file } = await params;
  const found = await readAvatarFile(file);
  if (!found) return new NextResponse("not found", { status: 404 });
  const { bytes, contentType } = found;
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return new NextResponse(ab, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
