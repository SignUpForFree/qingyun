-- 2026-06-10 — 四层长期记忆系统
--
-- 参考需求：产品设计以及需求管理/长记忆需求.md
--   memory_persona     第一层 永久人格记忆（每用户 1 行，增量微调不覆盖）
--   memory_events      第二层 重大事件记忆（append-only，时序堆叠永不覆盖）
--   memory_states      第三层 全周期过程状态（全量永久、无过期）
--   memory_extractions 萃取审计 / 幂等防重
--
-- 存储分工：SQLite 为结构化真相源；Milvus 仅存 embedding 做带过滤 ANN。
-- vector_status 记录每行向量是否已同步 Milvus（双写补偿）。

CREATE TABLE `memory_persona` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `traits` text DEFAULT '{}' NOT NULL,
  `revision` integer DEFAULT 0 NOT NULL,
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  `updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `memory_events` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `event_type` text NOT NULL,
  `title` text NOT NULL,
  `summary` text NOT NULL,
  `core_impact` text,
  `start_time` text,
  `end_time` text,
  `status_tag` text DEFAULT 'ongoing' NOT NULL,
  `is_current` integer DEFAULT 1 NOT NULL,
  `vector_status` text DEFAULT 'pending' NOT NULL,
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_memory_events_user_type` ON `memory_events` (`user_id`,`event_type`);
--> statement-breakpoint
CREATE INDEX `idx_memory_events_user_current` ON `memory_events` (`user_id`,`is_current`);
--> statement-breakpoint
CREATE INDEX `idx_memory_events_vector_status` ON `memory_events` (`vector_status`);
--> statement-breakpoint
CREATE TABLE `memory_states` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `dimension` text NOT NULL,
  `content` text NOT NULL,
  `emotion` text,
  `period_label` text,
  `is_current` integer DEFAULT 1 NOT NULL,
  `superseded_by` text,
  `source_ref` text,
  `vector_status` text DEFAULT 'pending' NOT NULL,
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_memory_states_user_dim` ON `memory_states` (`user_id`,`dimension`);
--> statement-breakpoint
CREATE INDEX `idx_memory_states_user_current` ON `memory_states` (`user_id`,`is_current`);
--> statement-breakpoint
CREATE INDEX `idx_memory_states_vector_status` ON `memory_states` (`vector_status`);
--> statement-breakpoint
CREATE TABLE `memory_extractions` (
  `id` text PRIMARY KEY NOT NULL,
  `conversation_id` text NOT NULL REFERENCES `conversations`(`id`) ON DELETE cascade,
  `msg_cursor` integer NOT NULL,
  `raw_output` text,
  `status` text NOT NULL,
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_memory_extractions_conv_cursor` ON `memory_extractions` (`conversation_id`,`msg_cursor`);
