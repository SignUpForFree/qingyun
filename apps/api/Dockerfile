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

# 复制后端源码（业务内核抽出 @qingyun/core 后一并 COPY）
COPY apps/api ./apps/api

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

WORKDIR /app/apps/api
CMD ["pnpm", "start"]
