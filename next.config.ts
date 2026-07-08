import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // monorepo 下避免 Turbopack 误把 app/ 当成 workspace root
  turbopack: {
    root: rootDir,
  },
  // 允许 127.0.0.1 访问 dev 资源（HMR WebSocket / Turbopack），否则用 IP 访问时 JS 加载失败
  allowedDevOrigins: ["127.0.0.1"],
  // Docker 镜像用 standalone 输出，体积小启动快（参 coin 项目模式）
  output: "standalone",
  // better-sqlite3 + lunar-javascript + @napi-rs/canvas 是 nodejs-only，不打 edge
  // @napi-rs/canvas 含 .node 原生 binding，Turbopack ESM 打包会报 non-ecmascript placeable asset，
  // 必须 external 出来由 Node runtime 自行 require。
  serverExternalPackages: [
    "better-sqlite3",
    "lunar-javascript",
    "@napi-rs/canvas",
  ],
  // 安全词库在运行时用 fs.readFileSync 读取（非 import），standalone trace 不会
  // 自动带上。lib 迁入 packages/core 后显式 include 进 standalone 输出，
  // 运行时 cwd=/app 下 packages/core/lib/safety/wordlists 即可命中。
  outputFileTracingIncludes: {
    "/**": ["./packages/core/lib/safety/wordlists/**/*"],
  },
  // 2026-05-09：prod standalone 默认很安静，这里把服务端 fetch 日志开起来，
  // 配合 middleware.ts 的 [req] 行 + 应用 console.log，docker compose logs 全可读
  logging: {
    fetches: { fullUrl: true },
    incomingRequests: true,
  },
};

export default nextConfig;
