-- 2026-06-12 — 记忆向量库 SQLite 后端（替代 Milvus 的资源轻量方案）
--
-- 背景：生产服务器内存吃不下 Milvus standalone（≥4G）。改用 SQLite 存 embedding，
-- Node 内 cosine 暴力检索（单用户记忆行数量级小，足够）。VECTOR_STORE=sqlite 启用；
-- Milvus 代码保留（VECTOR_STORE=milvus + MILVUS_ADDRESS 时仍可切回）。
--
--   mem_id  对应 memory_events.id（layer=2）/ memory_states.id（layer=3）
--   vector  Float32Array 小端字节序列，存 BLOB
--   user_id FK ON DELETE cascade，保证注销账号级联清理向量

CREATE TABLE `memory_vectors` (
  `mem_id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `layer` integer NOT NULL,
  `category` text NOT NULL,
  `status_tag` text NOT NULL,
  `is_current` integer DEFAULT true NOT NULL,
  `created_ts` integer NOT NULL,
  `dim` integer NOT NULL,
  `vector` blob NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_memory_vectors_user` ON `memory_vectors` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_memory_vectors_user_layer` ON `memory_vectors` (`user_id`,`layer`);--> statement-breakpoint
CREATE INDEX `idx_memory_vectors_user_current` ON `memory_vectors` (`user_id`,`is_current`);
