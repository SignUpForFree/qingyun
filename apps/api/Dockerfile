# @qingyun/api 独立后端镜像（Hono + tsx 运行 TS）
# 在 monorepo 根目录构建：docker build -f apps/api/Dockerfile -t qingyun-api .
FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

WORKDIR /app

# 复制 workspace 清单 + 锁文件做依赖缓存
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages ./packages

RUN pnpm install --filter @qingyun/api... --frozen-lockfile || pnpm install --filter @qingyun/api...

# 复制后端源码 + @qingyun/core 运行时仍引用的根资源：
#   - db/ ：core 的 @/db/seed/{slips-v2,gua64} 是 value import（梅花/签文用）；
#           db/migrations-sqlite 启动迁移用（getDb 按 cwd 解析，见下 WORKDIR/DB 说明）
#   - tsconfig.json 不需要（apps/api 自带），types/ 是 @/types/* 的 import type，
#     运行时被 tsx 完全擦除，无需 COPY
COPY apps/api ./apps/api
COPY db ./db

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# cwd = apps/api（pnpm start 在包目录跑）。
# - @/db/seed/* 的 value import 由 tsconfig paths(../../db) 解析，与 cwd 无关 → OK
# - DATABASE_URL 必须用绝对路径（file:/app/data/xxx.db）指向共享卷；不要用相对路径，
#   否则会落在 apps/api/ 下。
# - DB 迁移由 web 容器（Next 启动时 getDb 跑 migrate）负责；api 与 web 共享同一 SQLite
#   卷，api 只开库不迁移（cwd 下无 db/migrations-sqlite，getDb 自动跳过）。
WORKDIR /app/apps/api
CMD ["pnpm", "start"]
