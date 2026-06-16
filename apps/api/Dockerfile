# @qingyun/api 独立后端镜像（Hono + tsx 运行 TS）
# 在 monorepo 根目录构建：docker build -f apps/api/Dockerfile -t qingyun-api .
FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

# better-sqlite3 原生编译兜底：amd64 服务器上 prebuild-install 常因网络超时回退到
# node-gyp，而 bookworm-slim 默认无 python3/make/g++ → 编译失败。装上构建工具，
# 让 prebuild 超时也能从源码编译出 .node binding。
# apt 走腾讯云公网镜像：默认 deb.debian.org 从国内服务器拉取极慢（apt update 单步
# 就要 7min+，整步卡 20min 不动）。mirrors.tencent.com 公网可达（CVM 0.2s，本地构建
# 也能用），bookworm 用 deb822 格式 sources，security 同源 /debian-security。
RUN sed -i 's@\(deb\|security\)\.debian\.org@mirrors.tencent.com@g' \
      /etc/apt/sources.list.d/debian.sources 2>/dev/null || true \
 && apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 复制 workspace 清单 + 锁文件做依赖缓存
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages ./packages

RUN pnpm install --filter @qingyun/api... --frozen-lockfile || pnpm install --filter @qingyun/api...

# 复制后端源码 + @qingyun/core 运行时仍引用的根资源：
#   - db/ ：core 的 @/db/seed/{slips-v2,gua64} 是 value import（梅花/签文用）
#   - db/migrations-sqlite 启动迁移用（getDb 按 cwd=/app/apps/api 解析 db/migrations-sqlite）
#   - tsconfig.json 不需要（apps/api 自带），types/ 是 @/types/* 的 import type，
#     运行时被 tsx 完全擦除，无需 COPY
COPY apps/api ./apps/api
COPY db ./db
# 签文 Canvas 合成依赖 MaShanZheng 字体；split 下 slip-image 走 api 容器，必须带上 public/fonts
COPY public/fonts ./public/fonts
# 前后端拆分（strict_nodb）：web 容器不挂 DB、不跑迁移，DB 与迁移由 api 独占。
# getDb 在 cwd=/app/apps/api 解析 db/migrations-sqlite，故把迁移文件放到该路径下。
COPY db/migrations-sqlite ./apps/api/db/migrations-sqlite

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# cwd = apps/api（pnpm start 在包目录跑）。
# - @/db/seed/* 的 value import 由 tsconfig paths(../../db) 解析，与 cwd 无关 → OK
# - DATABASE_URL 必须用绝对路径（file:/app/data/xxx.db）指向 api 独占卷；不要用相对路径，
#   否则会落在 apps/api/ 下。
# - DB 迁移由 api 启动时跑（server.ts 启动即 getDb() 预热，见下）；web 不再持有 DB。
WORKDIR /app/apps/api
CMD ["pnpm", "start"]
