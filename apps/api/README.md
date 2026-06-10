# @qingyun/api — 独立后端服务

前后端拆分的后端入口（Hono + @hono/node-server）。当前为**可运行骨架**：双通道鉴权
（cookie + Bearer JWT）与统一流式协议（SSE / NDJSON 内容协商）已就绪。

```bash
pnpm install                       # 安装 hono / @hono/node-server（首次）
pnpm --filter @qingyun/api dev     # 本地起后端 :3001
curl localhost:3001/api/healthz
```

## 已就绪

- `src/auth.ts`：`requireAuth` middleware + `resolveUserId`，与单体 `lib/auth/{session,jwt}.ts` 等价（cookie 优先，其次 HS256 Bearer）。
- `src/stream.ts`：统一流式协议。同一事件流按客户端能力输出 SSE 或 NDJSON；事件类型与单体 `lib/chat/sse.ts` 对齐（meta/token/card/progress/retract/done/error）。
- `src/server.ts`：`/api/healthz`、`/api/me/ping`、`/api/stream/echo`（流式协议演示）。
- 部署：`deploy/docker-compose.split.yml` + `deploy/Caddyfile.split`（web+api 同域反代，规避 CORS）。

## 迁移 playbook（分阶段、每步保持绿）

1. **抽 `@qingyun/core`**：把单体 `lib/*` 业务内核迁到 `packages/core/src`，导出为 `@qingyun/core`；
   单体 Next 用 tsconfig paths 把 `@/lib/*` 指过去，保证 H5 不断。
   - 注意：`import "server-only"` 在纯 Node 后端需替换为 no-op（或在 core 内剥离该副作用 import）。
2. **平移路由**：每个 `app/api/X/route.ts` 的 handler 体 → `apps/api/src/routes/X.ts`，
   复用 `@qingyun/core`。`requireUserId()` → `requireAuth` + `c.get("userId")`。
   - 流式路由（chat / divination）用 `makeSink(negotiateFormat(c))` 产帧，替换 `lib/chat/sse.ts` 的 `frame/heartbeat`。
3. **补 REST**：周/月运势、会话消息、档案等 GET 端点（部分已在单体补齐，见下）。
4. **前端去 RSC 直读**：`apps/web`（现仓库根）把首页/运势/我的等 RSC 直读 `lib` 改为 `fetch` API。
5. **切部署**：`docker-compose.split.yml` 起 web+api 双容器 + Caddy 同域，下线单体。

## 长期记忆

记忆系统已在单体 `lib/memory/` 落地（schema / 萃取 / 检索 / cron / Milvus）。抽 core 时
连同迁入 `packages/memory`，后端在 chat 平移后于 `routeIntent` 处调 `retrieveMemory` 注入、
会话结束调 `maybeExtract`，cron 入口调 `registerMemoryJobs`。
