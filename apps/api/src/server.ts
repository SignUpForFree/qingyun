import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { getDb } from "@/lib/db/client";
import { requireAuth, resolveUserId } from "./auth.js";
import { makeSink, negotiateFormat, safeEnqueue } from "./stream.js";
import { fortune } from "./routes/fortune.js";
import { profiles } from "./routes/profiles.js";
import { me } from "./routes/me.js";
import { conversations } from "./routes/conversations.js";
import { chat } from "./routes/chat.js";
import { account } from "./routes/account.js";
import { phone } from "./routes/phone.js";
import { authRoutes } from "./routes/auth.js";
import { registerMisc } from "./routes/misc.js";
import { registerBinary } from "./routes/binary.js";
import { divination } from "./routes/divination.js";
import { registerAndStartCron } from "./cron.js";

/**
 * @qingyun/api — 独立后端服务（Hono + @hono/node-server）
 *
 * 前后端拆分的后端入口。当前为可运行骨架：双通道鉴权 + 统一流式协议（SSE/NDJSON）
 * 已就绪。业务路由在 @qingyun/core 抽出后逐个平移进来（见 docs / 计划 §A6）：
 *   每个 app/api/X/route.ts 的 handler 体迁到 routes/X.ts，复用 @qingyun/core 的 lib/*。
 *
 * 启动：pnpm --filter @qingyun/api dev
 */
const app = new Hono();

app.get("/api/healthz", (c) => c.json({ ok: true, service: "qingyun-api", ts: Date.now() }));

// 当前登录态探测（cookie 或 Bearer），不强制
app.get("/api/me/ping", (c) => {
  const userId = resolveUserId(c);
  return c.json({ authenticated: Boolean(userId), userId });
});

// ── 已平移业务路由（复用 @qingyun/core）──
app.route("/api/fortune", fortune);
app.route("/api/me/profiles", profiles);
app.route("/api/me/account", account);
app.route("/api/me/phone", phone);
app.route("/api/me", me);
app.route("/api/chat/conversations", conversations);
app.route("/api/chat", chat);
app.route("/api/divination", divination);
app.route("/api/auth", authRoutes);
registerMisc(app);
registerBinary(app);

/**
 * 统一流式协议演示端点：证明同一事件流可同时喂 H5(SSE) 与小程序(NDJSON)。
 * 真实 chat 平移后，这里替换为调用 @qingyun/core 的 routeIntent / chat。
 */
app.post("/api/stream/echo", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}) as { text?: string });
  const text = String(body.text ?? "");
  const sink = makeSink(negotiateFormat(c));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      safeEnqueue(controller, sink.frame("meta", { format: sink.format }));
      for (const ch of [...text]) {
        safeEnqueue(controller, sink.frame("token", ch));
        await new Promise((r) => setTimeout(r, 10));
      }
      safeEnqueue(controller, sink.frame("done", {}));
      controller.close();
    },
  });

  return new Response(stream, { headers: sink.headers });
});

// 前后端拆分（strict_nodb）：api 独占 SQLite + 迁移。
// 启动即 getDb() 预热：跑一次 migrate + seed，fail-fast（避免首请求才暴露迁移错）。
try {
  getDb();
  console.info("[qingyun-api] db ready (migrate + seed ok)");
} catch (e) {
  console.error("[qingyun-api] db init failed", e);
  process.exit(1);
}

// 拆分后 cron 收口到 api（web=CRON_ENABLED=0）。内部按 CRON_ENABLED 决定是否真调度。
registerAndStartCron();

const port = Number(process.env.PORT ?? 3001);
serve({ fetch: app.fetch, port }, (info) => {
  console.info(`[qingyun-api] listening on :${info.port}`);
});

export { app };
