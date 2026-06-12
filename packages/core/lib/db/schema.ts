import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * V2.0 SQLite Schema (drizzle ORM) — 14 tables per spec §2.2
 *
 * Reference: docs/superpowers/specs/2026-04-27-qingyun-full-impl-design.md
 *
 * 设计原则（spec §2.1）:
 *   - wipe + 重建：不写迁移脚本，schema 一次到位（V1.0 数据丢弃）
 *   - 所有 PK 用 text uuid v4（crypto.randomUUID()）；timestamps 用 ISO 8601 文本
 *   - JSON 字段用 text 列存（lib/db/json.ts 的 parse/serialize helper）
 *   - bool → integer({ mode: "boolean" })
 *   - 删除策略（spec §2.3 #2）:
 *       注销 user → CASCADE 全清
 *       删档案 → fortunes_*.profile_id CASCADE; conversations.profile_id /
 *                messages.profile_id_used SET NULL（保留历史）
 */

const tsNow = (name: string) =>
  text(name)
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);

// ---------- 1. users ----------
export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  created_at: tsNow("created_at"),
  updated_at: tsNow("updated_at"),
  last_seen_at: text("last_seen_at"),
  privacy_accepted_at: text("privacy_accepted_at"),
});

// ---------- 2. wechat_bind ----------
export const wechatBind = sqliteTable(
  "wechat_bind",
  {
    user_id: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    openid: text("openid").notNull(),
    unionid: text("unionid"),
    nickname: text("nickname"),
    avatar_url: text("avatar_url"),
    raw_userinfo: text("raw_userinfo"), // JSON
    bound_at: tsNow("bound_at"),
    last_synced_at: text("last_synced_at"),
    last_oa_error: text("last_oa_error"),
  },
  (t) => [
    // openid UNIQUE 用 uniqueIndex 命名（spec §2.4 / 避免 .unique() 自动生成 + 显式 index 重复建索引）
    uniqueIndex("idx_wechat_bind_openid").on(t.openid),
    index("idx_wechat_bind_unionid").on(t.unionid),
  ],
);

// ---------- 3. phone_bind ----------
export const phoneBind = sqliteTable(
  "phone_bind",
  {
    user_id: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    phone_e164: text("phone_e164").notNull().unique(),
    bound_at: tsNow("bound_at"),
    last_changed_at: text("last_changed_at"),
  },
  (t) => [index("idx_phone_bind_phone").on(t.phone_e164)],
);

// ---------- 4. profiles ----------
export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // is_default：业务约束「每个 user_id 至多 1 行 is_default = 1」由应用层 setDefault() 在事务内保证
    // （spec §2.2 #4 / §2.3 #2）；schema 层不加 partial unique index 是因为 SQLite 0.45 drizzle 没有简洁 DSL
    is_default: integer("is_default", { mode: "boolean" }).notNull().default(false),
    nickname: text("nickname").notNull(),
    avatar_url: text("avatar_url"),
    gender: text("gender", { enum: ["male", "female", "other"] }).notNull(),
    birth_date: text("birth_date").notNull(),
    birth_time: text("birth_time").notNull(),
    birth_calendar: text("birth_calendar", { enum: ["solar", "lunar"] })
      .notNull()
      .default("solar"),
    // 农历闰月标志：true 时 birth_date 的"月"指闰月（如 1995 闰八月）；
    // 公历或非闰月年永远 false。chart.ts toBaseSolarTime 用它给 lunar.js 传 -month。
    birth_is_leap_month: integer("birth_is_leap_month", { mode: "boolean" })
      .notNull()
      .default(false),
    birth_place: text("birth_place").notNull(),
    current_address: text("current_address"),
    bazi_pillars: text("bazi_pillars"), // JSON cache (avoid recomputing lunar.js)
    created_at: tsNow("created_at"),
    updated_at: tsNow("updated_at"),
  },
  (t) => [index("idx_profiles_user_default").on(t.user_id, sql`${t.is_default} DESC`)],
);

// ---------- 5. conversations ----------
export const conversations = sqliteTable(
  "conversations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    profile_id: text("profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    summary: text("summary"),
    summary_msg_count: integer("summary_msg_count").notNull().default(0),
    last_intent: text("last_intent"),
    last_message_at: text("last_message_at"),
    created_at: tsNow("created_at"),
  },
  (t) => [index("idx_conversations_user_time").on(t.user_id, sql`${t.last_message_at} DESC`)],
);

// ---------- 6. messages ----------
export const messages = sqliteTable(
  "messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversation_id: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
    content: text("content").notNull(),
    intent: text("intent", { enum: ["chat", "divination", "dream", "bazi", "meihua"] }),
    metadata: text("metadata"), // JSON
    profile_id_used: text("profile_id_used").references(() => profiles.id, {
      onDelete: "set null",
    }),
    tokens_used: integer("tokens_used").notNull().default(0),
    created_at: tsNow("created_at"),
  },
  (t) => [
    index("idx_messages_conv_time").on(t.conversation_id, t.created_at),
    index("idx_messages_intent_time").on(t.intent, sql`${t.created_at} DESC`),
  ],
);

// ---------- 7. fortunes_daily ----------
export const fortunesDaily = sqliteTable(
  "fortunes_daily",
  {
    profile_id: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    overall: integer("overall").notNull(),
    scores: text("scores").notNull(), // JSON
    one_liner: text("one_liner"),
    attributes: text("attributes").notNull(), // JSON
    reading: text("reading").notNull(),
    /**
     * reading 来源（M5 / 2026-05-04 加列）
     *   - "fallback"：本地模板池兜底（lib/fortune/reading-fallback.ts，21 选 1 hash 抽）
     *   - "ai"：DeepSeek v4 Pro 生成（lib/ai/prompts/fortune-reading.ts）
     * 客户端 ReadingAutoRegen 检测 != "ai" 时一次性触发 /api/fortune/today/regenerate
     */
    reading_source: text("reading_source").notNull().default("fallback"),
    generated_at: tsNow("generated_at"),
  },
  (t) => [
    primaryKey({ columns: [t.profile_id, t.date] }),
    check("fortunes_daily_overall_range", sql`${t.overall} BETWEEN 0 AND 100`),
  ],
);

// ---------- 8. fortunes_weekly ----------
export const fortunesWeekly = sqliteTable(
  "fortunes_weekly",
  {
    profile_id: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    week_start: text("week_start").notNull(),
    overall: integer("overall"),
    scores: text("scores"), // JSON
    one_liner: text("one_liner"),
    reading: text("reading"),
    /** "fallback" | "ai"（与 fortunes_daily 同义；2026-05-07 加列） */
    reading_source: text("reading_source").notNull().default("fallback"),
    generated_at: tsNow("generated_at"),
  },
  (t) => [primaryKey({ columns: [t.profile_id, t.week_start] })],
);

// ---------- 9. fortunes_monthly ----------
export const fortunesMonthly = sqliteTable(
  "fortunes_monthly",
  {
    profile_id: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    overall: integer("overall"),
    scores: text("scores"), // JSON
    one_liner: text("one_liner"),
    reading: text("reading"),
    /** "fallback" | "ai"（与 fortunes_daily 同义；2026-05-07 加列） */
    reading_source: text("reading_source").notNull().default("fallback"),
    generated_at: tsNow("generated_at"),
  },
  (t) => [primaryKey({ columns: [t.profile_id, t.month] })],
);

// ---------- 10. slips（100 签字典，seed 后只读） ----------
export const slips = sqliteTable("slips", {
  number: integer("number").primaryKey(),
  level: text("level", {
    enum: ["上上", "上吉", "吉", "平", "渐顺", "慎行"],
  }).notNull(),
  title: text("title").notNull(),
  poem: text("poem").notNull(),
  default_reading: text("default_reading").notNull(),
  category_readings: text("category_readings").notNull(), // JSON (6 dims)
});

// ---------- 11. gua64（64 卦字典，seed 后只读） ----------
export const gua64 = sqliteTable("gua64", {
  number: integer("number").primaryKey(),
  name: text("name").notNull(),
  upper: text("upper").notNull(),
  lower: text("lower").notNull(),
  pan_ci: text("pan_ci").notNull(),
  yao_ci: text("yao_ci").notNull(), // JSON (6 lines)
});

// ---------- 12. cron_runs ----------
export const cronRuns = sqliteTable(
  "cron_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    task_name: text("task_name").notNull(),
    started_at: tsNow("started_at"),
    finished_at: text("finished_at"),
    status: text("status", { enum: ["running", "success", "failed"] }).notNull(),
    affected_rows: integer("affected_rows"),
    error: text("error"),
  },
  (t) => [index("idx_cron_runs_task_time").on(t.task_name, sql`${t.started_at} DESC`)],
);

// ---------- 13. wechat_template_log ----------
export const wechatTemplateLog = sqliteTable(
  "wechat_template_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    template_id: text("template_id").notNull(),
    template_data: text("template_data"), // JSON
    sent_at: tsNow("sent_at"),
    status: text("status", { enum: ["queued", "sent", "failed"] }).notNull(),
    raw_response: text("raw_response"),
  },
  (t) => [index("idx_template_log_user_time").on(t.user_id, sql`${t.sent_at} DESC`)],
);

// ---------- 14. wechat_token（单例缓存） ----------
export const wechatToken = sqliteTable("wechat_token", {
  type: text("type", { enum: ["access_token", "jsapi_ticket"] }).primaryKey(),
  value: text("value").notNull(),
  expires_at: integer("expires_at").notNull(), // ms epoch
});

// ---------- 15. subscriptions ----------
export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: text("plan", { enum: ["free", "premium"] }).notNull().default("free"),
    started_at: text("started_at"),
    expires_at: text("expires_at"),
    provider: text("provider"), // "wechat_pay" | "manual" 等
    trade_no: text("trade_no"),
    created_at: tsNow("created_at"),
    updated_at: tsNow("updated_at"),
  },
  (t) => [index("idx_subscriptions_user").on(t.user_id)],
);

// =====================================================================
// 四层长期记忆系统（migration 0005 / docs: 产品设计以及需求管理/长记忆需求.md）
//
//   第一层 memory_persona     永久人格记忆（每用户 1 行，增量微调不覆盖）
//   第二层 memory_events      重大事件记忆（append-only，时序堆叠永不覆盖，规则7）
//   第三层 memory_states      全周期过程状态（全量永久、无过期，仅去重/状态迭代）
//   第四层                     10 轮内存窗口，不落地（复用 summarizer MEMORY_ROUNDS）
//
//   存储分工：SQLite 为结构化真相源 + 状态标签；Milvus 仅存 embedding 做带过滤 ANN。
//   每条 events/states 行带 vector_status，记录其向量是否已同步到 Milvus（双写补偿）。
// =====================================================================

// ---------- 16. memory_persona（第一层：永久人格记忆） ----------
export const memoryPersona = sqliteTable("memory_persona", {
  user_id: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // JSON：先天命理 / 性格底色 / 心理底色 / 长期偏好 等分类聚合（lib/memory 维护结构）
  traits: text("traits").notNull().default("{}"),
  // 每次增量 merge +1，用于乐观并发 / 调试
  revision: integer("revision").notNull().default(0),
  created_at: tsNow("created_at"),
  updated_at: tsNow("updated_at"),
});

// ---------- 17. memory_events（第二层：重大事件，append-only 时序堆叠） ----------
export const memoryEvents = sqliteTable(
  "memory_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // 感情 / 事业 / 财运 / 健康 / 玄学 / 人际 / 心理 等（应用层 zod 校验，不在 schema 锁死）
    event_type: text("event_type").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    core_impact: text("core_impact"),
    // 事件时间区间（ISO 文本 / 自然语言时间锚点，可空）
    start_time: text("start_time"),
    end_time: text("end_time"),
    // 进行中 ongoing / 已结束 ended / 历史过期 historical
    status_tag: text("status_tag", { enum: ["ongoing", "ended", "historical"] })
      .notNull()
      .default("ongoing"),
    // 是否为该 event_type 下当前生效状态（规则8 检索过滤用）
    is_current: integer("is_current", { mode: "boolean" }).notNull().default(true),
    // 向量同步状态：pending 待写 / synced 已写 / failed 写失败待重试（双写补偿）
    vector_status: text("vector_status", { enum: ["pending", "synced", "failed"] })
      .notNull()
      .default("pending"),
    created_at: tsNow("created_at"),
  },
  (t) => [
    index("idx_memory_events_user_type").on(t.user_id, t.event_type),
    index("idx_memory_events_user_current").on(t.user_id, t.is_current),
    index("idx_memory_events_vector_status").on(t.vector_status),
  ],
);

// ---------- 18. memory_states（第三层：全周期过程状态，全量永久） ----------
export const memoryStates = sqliteTable(
  "memory_states",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // 事业 / 感情 / 财运 / 心理 / 梦境 / 人际 / 健康
    dimension: text("dimension").notNull(),
    content: text("content").notNull(),
    emotion: text("emotion"),
    period_label: text("period_label"),
    // 当前生效 true / 历史过期 false（状态迭代时旧条目翻 false，不删除）
    is_current: integer("is_current", { mode: "boolean" }).notNull().default(true),
    // 被哪条新状态取代（状态演变链路追溯）
    superseded_by: text("superseded_by"),
    // 来源引用（conversationId 或 messageId，便于回溯）
    source_ref: text("source_ref"),
    vector_status: text("vector_status", { enum: ["pending", "synced", "failed"] })
      .notNull()
      .default("pending"),
    created_at: tsNow("created_at"),
  },
  (t) => [
    index("idx_memory_states_user_dim").on(t.user_id, t.dimension),
    index("idx_memory_states_user_current").on(t.user_id, t.is_current),
    index("idx_memory_states_vector_status").on(t.vector_status),
  ],
);

// ---------- 19. memory_extractions（萃取审计 / 幂等防重） ----------
export const memoryExtractions = sqliteTable(
  "memory_extractions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversation_id: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    // 萃取时该会话已处理到的消息条数游标，防止同段对话重复萃取
    msg_cursor: integer("msg_cursor").notNull(),
    // LLM 原始分流输出（JSON），调试 / 复盘用
    raw_output: text("raw_output"),
    // ok / skipped / error
    status: text("status", { enum: ["ok", "skipped", "error"] }).notNull(),
    created_at: tsNow("created_at"),
  },
  (t) => [
    uniqueIndex("idx_memory_extractions_conv_cursor").on(t.conversation_id, t.msg_cursor),
  ],
);

// ---------- 20. memory_vectors（向量库 SQLite 后端：替代 Milvus 的资源轻量方案） ----------
//   服务器内存吃不下 Milvus standalone（≥4G），改用 SQLite 存 embedding，Node 内 cosine
//   暴力检索（单用户记忆行数量级小，足够）。VECTOR_STORE=sqlite 时启用；Milvus 代码保留。
//   mem_id 对应 memory_events.id（layer=2）/ memory_states.id（layer=3）。
//   vector 以 Float32 小端字节存 BLOB；带 user_id FK 保证注销账号级联清理。
export const memoryVectors = sqliteTable(
  "memory_vectors",
  {
    mem_id: text("mem_id").primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    layer: integer("layer").notNull(),
    category: text("category").notNull(),
    status_tag: text("status_tag").notNull(),
    is_current: integer("is_current", { mode: "boolean" }).notNull().default(true),
    created_ts: integer("created_ts").notNull(),
    // 向量维度（与 embedding 一致；检索时按维度对齐，跨模型混存时跳过不匹配的）
    dim: integer("dim").notNull(),
    // Float32Array 小端字节序列
    vector: blob("vector").notNull(),
  },
  (t) => [
    index("idx_memory_vectors_user").on(t.user_id),
    index("idx_memory_vectors_user_layer").on(t.user_id, t.layer),
    index("idx_memory_vectors_user_current").on(t.user_id, t.is_current),
  ],
);

// ---------- 类型 export（drizzle $inferSelect / $inferInsert） ----------
export type User = typeof users.$inferSelect;
export type UserInsert = typeof users.$inferInsert;

export type WechatBind = typeof wechatBind.$inferSelect;
export type WechatBindInsert = typeof wechatBind.$inferInsert;

export type PhoneBind = typeof phoneBind.$inferSelect;
export type PhoneBindInsert = typeof phoneBind.$inferInsert;

export type Profile = typeof profiles.$inferSelect;
export type ProfileInsert = typeof profiles.$inferInsert;

export type Conversation = typeof conversations.$inferSelect;
export type ConversationInsert = typeof conversations.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type MessageInsert = typeof messages.$inferInsert;

export type FortuneDaily = typeof fortunesDaily.$inferSelect;
export type FortuneDailyInsert = typeof fortunesDaily.$inferInsert;

export type FortuneWeekly = typeof fortunesWeekly.$inferSelect;
export type FortuneWeeklyInsert = typeof fortunesWeekly.$inferInsert;

export type FortuneMonthly = typeof fortunesMonthly.$inferSelect;
export type FortuneMonthlyInsert = typeof fortunesMonthly.$inferInsert;

export type Slip = typeof slips.$inferSelect;
export type SlipInsert = typeof slips.$inferInsert;

export type Gua64 = typeof gua64.$inferSelect;
export type Gua64Insert = typeof gua64.$inferInsert;

export type CronRun = typeof cronRuns.$inferSelect;
export type CronRunInsert = typeof cronRuns.$inferInsert;

export type WechatTemplateLog = typeof wechatTemplateLog.$inferSelect;
export type WechatTemplateLogInsert = typeof wechatTemplateLog.$inferInsert;

export type WechatToken = typeof wechatToken.$inferSelect;
export type WechatTokenInsert = typeof wechatToken.$inferInsert;

export type Subscription = typeof subscriptions.$inferSelect;
export type SubscriptionInsert = typeof subscriptions.$inferInsert;

export type MemoryPersona = typeof memoryPersona.$inferSelect;
export type MemoryPersonaInsert = typeof memoryPersona.$inferInsert;

export type MemoryEvent = typeof memoryEvents.$inferSelect;
export type MemoryEventInsert = typeof memoryEvents.$inferInsert;

export type MemoryState = typeof memoryStates.$inferSelect;
export type MemoryStateInsert = typeof memoryStates.$inferInsert;

export type MemoryExtraction = typeof memoryExtractions.$inferSelect;
export type MemoryExtractionInsert = typeof memoryExtractions.$inferInsert;

