import type { Hono } from "hono";
import {
  AVATAR_ALLOWED_MIME,
  AVATAR_MAX_BYTES,
  AvatarProfileNotFoundError,
  NoProfileError,
  readAvatarFile,
  saveAvatarForUser,
} from "@/lib/profile/avatar-store";
import {
  renderSlipToBuffer,
  SLIP_LAYOUT_VERSION,
  type SlipCategory,
} from "@/lib/canvas/slip-render";
import { getSlip, DIVINATION_DIMS } from "@/lib/divination/slips";
import { resolveUserId } from "../auth.js";

function isValidCategory(s: string): s is SlipCategory {
  return (DIVINATION_DIMS as readonly string[]).includes(s);
}

/**
 * 二进制端点（平移自 app/api 的 avatar serve / 上传 / 抽签图）。挂绝对路径，
 * 避免与 /api/me、/api/divination 等 mount base 混淆。
 *
 * 拆分部署提醒：avatar 落盘/读取共享卷，api 与 web 必须用同一 AVATAR_STORAGE_ROOT。
 */
export function registerBinary(app: Hono): void {
  // ── GET /api/avatar/:file（public 头像静态 serve）──
  app.get("/api/avatar/:file", async (c) => {
    const found = await readAvatarFile(c.req.param("file"));
    if (!found) return c.text("not found", 404);
    const { bytes, contentType } = found;
    const ab = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    return new Response(ab, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  // ── POST /api/me/avatar（上传当前用户头像，需登录）──
  app.post("/api/me/avatar", async (c) => {
    const userId = resolveUserId(c);
    if (!userId) return c.text("unauthorized", 401);

    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return c.json({ error: "invalid_form" }, 400);
    }
    const file = form.get("file");
    const profileIdRaw = form.get("profile_id");
    if (!(file instanceof Blob)) return c.json({ error: "missing_file" }, 400);
    if (!AVATAR_ALLOWED_MIME.has(file.type)) return c.json({ error: "invalid_mime" }, 400);
    if (file.size === 0) return c.json({ error: "empty_file" }, 400);
    if (file.size > AVATAR_MAX_BYTES) {
      return c.json({ error: "file_too_large", limit: AVATAR_MAX_BYTES }, 400);
    }

    const buf = Buffer.from(await file.arrayBuffer());
    try {
      const { url, profileId } = await saveAvatarForUser(
        userId,
        buf,
        file.type,
        typeof profileIdRaw === "string" ? profileIdRaw : null,
      );
      return c.json({ url, profile_id: profileId });
    } catch (e) {
      if (e instanceof NoProfileError) return c.json({ error: "no_profile" }, 400);
      if (e instanceof AvatarProfileNotFoundError) {
        return c.json({ error: "profile_not_found" }, 404);
      }
      throw e;
    }
  });

  // ── GET /api/divination/slip-image/:n?category=…（抽签图 PNG）──
  app.get("/api/divination/slip-image/:n", async (c) => {
    const n = c.req.param("n");
    const slipNumber = Number.parseInt(n, 10);
    if (!Number.isFinite(slipNumber) || slipNumber < 1 || slipNumber > 100) {
      return c.json({ error: `slipNumber 必须是 1-100，收到 ${n}` }, 400);
    }
    let slip;
    try {
      slip = getSlip(slipNumber);
    } catch {
      return c.json({ error: `第 ${slipNumber} 签不存在` }, 404);
    }
    const rawCategory = c.req.query("category");
    const category = rawCategory && isValidCategory(rawCategory) ? rawCategory : undefined;
    const dimensionReading = category ? slip.categoryReadings[category] : undefined;

    const png = await renderSlipToBuffer({
      slipNumber: slip.number,
      level: slip.level,
      title: slip.title,
      poem: slip.poem,
      category,
      dimensionReading,
    });

    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
        "X-Slip-Layout": String(SLIP_LAYOUT_VERSION),
        "Content-Length": String(png.length),
      },
    });
  });
}
