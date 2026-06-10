# @qingyun/api — 独立后端服务

前后端拆分的后端入口（Hono + @hono/node-server，tsx 直跑 TS）。双通道鉴权（cookie +
Bearer JWT）、统一流式协议（SSE / NDJSON 内容协商）、以及**首批只读业务路由**已落地并
本地验证通过。

```bash
pnpm install                       # 安装 hono / zod / @qingyun/core link（首次）
pnpm --filter @qingyun/api dev     # 本地起后端 :3001
curl localhost:3001/api/healthz
```

## 架构关键点（已踩平的坑）

- **业务内核 `@qingyun/core`**：单体 `lib/*` 已下沉到 `packages/core/lib/*`。apps/api 通过
  `tsconfig.json` 的 `paths` 把 `@/lib/*`、`@/db/*`、`@/types/*`、`@/*` 指回仓库根，
  **tsx 运行时会读 tsconfig paths**（已验证：能 import core 并跑通真实 bazi 排盘）。
- **`server-only` 在纯 Node 会抛错**：它的 default export 直接 throw，只有 `react-server`
  导出条件是 no-op。所以 dev/start 脚本都带 `--conditions=react-server`，让 Node 解析到
  `empty.js`。**新增任何引 core 的入口都要保留这个 flag**（tsconfig 里把 `server-only`
  指向 stub 对 bare specifier 不生效，实测要靠 condition）。
- **typecheck**：apps/api 的 `tsc` 会顺着 import 深检 core 源码，因此 include 里加了
  `../../packages/core/lib/**/*.d.ts`（捞 `lunar-javascript` 等 ambient 声明），否则报
  一堆 implicit any。

## 已就绪

- `src/auth.ts`：`resolveUserId` / `requireAuth` / `ensureUserId`，复用 core 的 `jwt` +
  `cookie-{keys,flags}`（不重复实现，零漂移）。cookie 优先，其次 HS256 Bearer；
  `ensureUserId` 匿名时铸 `qy_uid` cookie（与单体一致，生产不落库）。
- `src/stream.ts`：统一流式协议。同一事件流按客户端能力输出 SSE 或 NDJSON；事件类型与
  单体 `lib/chat/sse.ts` 对齐（meta/token/card/progress/retract/done/error）。
- **已平移路由**（`src/routes/*`，全部复用 `@qingyun/core`）：
  - `GET /api/fortune/{today,weekly,monthly}`（ensureUserId，无默认档 → 404 needs_profile）
  - `GET/POST /api/me/profiles`、`PUT/DELETE /api/me/profiles/:id`（requireAuth + zod 校验）
  - `GET /api/me/subscription`
  - `GET /api/chat/conversations/:id/messages`（查询逻辑抽到 core `lib/chat/history.ts`，H5 共用）
- `src/server.ts`：上述路由 + `/api/healthz`、`/api/me/ping`、`/api/stream/echo`。
- 部署：`deploy/docker-compose.split.yml` + `deploy/Caddyfile.split`（web+api 同域反代，规避 CORS）。

## 迁移 playbook（分阶段、每步保持绿）

1. ✅ **抽 `@qingyun/core`**：`lib/*` → `packages/core/lib/*`，tsconfig paths 重指，H5 零改动。
   typecheck / test(1580) / `next build` 均绿。
2. 🔵 **平移路由**（进行中）：每个 `app/api/X/route.ts` 的 handler 体 → `apps/api/src/routes/X.ts`，
   复用 `@qingyun/core`。`requireUserId()` → `requireAuth` + `c.get("userId")`，
   `ensureUserId()` → `ensureUserId(c)`。首批只读 GET 已平移（见上）。**剩余**：
   - 写/认证类：`me/avatar`、`me/phone/*`、`me/account/{delete,export}`、`feedback`、
     `logout`、`auth/wechat*`、`intent/classify`、`fortune/*/regenerate`、`profiles` 已含。
   - 流式类（chat / divination/{qianwen,bazi,meihua,dream}）：用
     `makeSink(negotiateFormat(c))` 产帧替换 `lib/chat/sse.ts`；**务必透传 abort**
     （`c.req.raw.signal` → core `chat({ abortSignal })`，见单体已知坑 #14）。
3. ✅ **补 REST**：周/月运势、会话消息已在单体补齐并同步平移到 api。
4. ⬜ **前端去 RSC 直读**：仓库根（未来 `apps/web`）把首页/运势/我的等 RSC 直读 `lib`
   改为 `fetch` API（同域反代后免 CORS）。
5. ⬜ **切部署**：`docker-compose.split.yml` 起 web+api 双容器 + Caddy 同域，验证 cwd /
   `DATABASE_URL`（绝对路径）/ 迁移归属（web 容器）后下线单体。

## 长期记忆

记忆系统已在 `packages/core/lib/memory/` 落地（schema / 萃取 / 检索 / cron / Milvus）。
后端 chat 平移后：`routeIntent` 处调 `retrieveMemory` 注入、会话结束调 `maybeExtract`、
cron 入口调 `registerMemoryJobs`。默认 `MEMORY_ENABLED=0`，未配 Milvus/embedding 时优雅降级。
