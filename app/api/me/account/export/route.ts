import { NextResponse } from "next/server";
import { ensureUserId } from "@/lib/auth/session";
import { exportAccount } from "@/lib/account/repo";

/**
 * GET /api/me/account/export — 个人信息导出（PIPL §45 数据可携权）
 *
 * 数据收集逻辑收敛到 @qingyun/core 的 account/repo，H5 与独立后端共用。
 */
export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const userId = await ensureUserId();
  const payload = await exportAccount(userId);
  if (!payload) {
    return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  }

  const body = JSON.stringify(payload, null, 2);
  const filename = `qingyun-export-${userId.slice(0, 8)}-${Date.now()}.json`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
