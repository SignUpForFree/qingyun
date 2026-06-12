/**
 * 长期记忆端到端验证脚本（本地，throwaway DB）
 *
 * 跑真实 DeepSeek 萃取（最不确定的一环：能否从对话产出合理的三层记忆 JSON）+
 * 三层分流落库 + RAG 检索注入。向量层默认 mock embedding + 进程内库（不依赖 Milvus/TEI），
 * 也可通过 env 切到真 TEI + Milvus（见底部用法）。
 *
 * 用法：
 *   TSX_TSCONFIG_PATH=apps/api/tsconfig.json \
 *   node --env-file=.env.local --import tsx scripts/validate-memory.ts
 *
 * 真向量栈（先 docker compose -f deploy/docker-compose.memory.yml up -d）：
 *   EMBEDDING_KIND=tei EMBEDDING_BASE_URL=http://127.0.0.1:8080 \
 *   MILVUS_ADDRESS=127.0.0.1:19530 ...（同上命令）
 */
process.env.MEMORY_ENABLED = "1";
if (!process.env.NODE_ENV) (process.env as Record<string, string>).NODE_ENV = "development";
// 强制 throwaway DB（即便 .env.local 里 DATABASE_URL=file:./dev.db 也不污染 dev 库）
process.env.DATABASE_URL = "file:./tmp-memory-validate.db";

import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, closeDb } from "@/lib/db/client";
import {
  users,
  conversations,
  messages,
  memoryPersona,
  memoryEvents,
  memoryStates,
} from "@/lib/db/schema";
import { runExtraction } from "@/lib/memory/extract/service";
import { retrieveMemory, buildMemoryPromptBlock } from "@/lib/memory";
import { getEmbeddingConfig, getMilvusConfig } from "@/lib/memory/config";
import { memoryVectors } from "@/lib/db/schema";

// 模拟一段有萃取价值的玄学对话：先天信息 + 一段已结束的感情 + 事业压力 + 焦虑情绪
const SCRIPT: Array<{ role: "user" | "assistant"; content: string }> = [
  {
    role: "user",
    content:
      "我是 1995 年 8 月 12 日早上 7 点出生在杭州的女生，想了解下我的命格。最近心里很不安。",
  },
  {
    role: "assistant",
    content:
      "你是乙亥日主，八字偏弱，喜用神为水木。先天心思细腻、重感情，容易内耗。最近的不安我们可以聊聊。",
  },
  {
    role: "user",
    content:
      "上个月刚和谈了三年的男朋友分手了，是他提的，我到现在还缓不过来，每天失眠、胸口发闷。",
  },
  {
    role: "assistant",
    content: "三年的感情结束确实需要时间消化。分手这件事对你冲击很大，先照顾好睡眠。",
  },
  {
    role: "user",
    content:
      "而且工作也不顺，我做产品经理，最近一直加班，领导还总否定我的方案，压力特别大，有点想离职但又不敢。",
  },
  {
    role: "assistant",
    content: "事业上的瓶颈叠加感情创伤，双重压力。离职是大决定，可以先梳理清楚再说。",
  },
  {
    role: "user",
    content:
      "我从小就是这种纠结犹豫的性格，遇事容易往坏处想。你帮我看看接下来感情和事业会怎样吧。",
  },
  {
    role: "assistant",
    content:
      "你属于谨慎型决策者，先天敏感。接下来一段时间宜守不宜进，感情顺其自然，事业稳住当下。",
  },
];

function section(title: string) {
  console.log(`\n${"━".repeat(60)}\n  ${title}\n${"━".repeat(60)}`);
}

async function main() {
  const emb = getEmbeddingConfig();
  const milvus = getMilvusConfig();
  section("配置");
  console.log("MEMORY_ENABLED:", process.env.MEMORY_ENABLED);
  console.log("DATABASE_URL  :", process.env.DATABASE_URL);
  console.log("Embedding     :", emb.kind, emb.kind === "tei" ? emb.baseUrl : "", `dim=${emb.dim}`);
  const storeKind = process.env.VECTOR_STORE ?? (milvus ? "milvus" : "memory");
  console.log("Vector store  :", storeKind, milvus ? `(${milvus.address})` : "");
  console.log("AI gateway    :", process.env.AI_GATEWAY_BASE_URL, process.env.AI_GATEWAY_MODEL);

  const db = getDb();

  // 1. 造一个用户 + 会话 + 多轮消息
  const userId = randomUUID();
  const convId = randomUUID();
  await db.insert(users).values({ id: userId });
  await db.insert(conversations).values({ id: convId, user_id: userId, title: "记忆验证会话" });
  for (const m of SCRIPT) {
    await db.insert(messages).values({
      conversation_id: convId,
      role: m.role,
      content: m.content,
      intent: "chat",
    });
  }
  console.log(`\n已写入 user=${userId.slice(0, 8)} conv=${convId.slice(0, 8)}，消息 ${SCRIPT.length} 条`);

  // 2. 跑真实 LLM 萃取（单次解析 → 三层分流落库）
  section("Step 1：runExtraction（真实 DeepSeek 萃取，可能 20-40s）");
  const t0 = Date.now();
  const res = await runExtraction(convId);
  console.log(`status=${res.status}  cursor=${res.cursor}  耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log("分流计数 counts:", JSON.stringify(res.counts ?? {}, null, 2));

  // 3. 查三层落库结果
  section("Step 2：三层落库结果（SQLite memory_* 表）");
  const persona = await db.select().from(memoryPersona).where(eq(memoryPersona.user_id, userId));
  const events = await db.select().from(memoryEvents).where(eq(memoryEvents.user_id, userId));
  const states = await db.select().from(memoryStates).where(eq(memoryStates.user_id, userId));

  console.log(`\n【第一层 人格 persona】${persona.length} 行`);
  for (const p of persona) console.log("  traits:", p.traits);

  console.log(`\n【第二层 重大事件 events】${events.length} 行`);
  for (const e of events) {
    console.log(
      `  [${e.event_type}] ${e.title} | 状态=${e.status_tag} current=${e.is_current} vec=${e.vector_status}`,
    );
    console.log(`     ${e.summary}`);
  }

  console.log(`\n【第三层 过程状态 states】${states.length} 行`);
  for (const s of states) {
    console.log(`  [${s.dimension}] vec=${s.vector_status} current=${s.is_current}`);
    console.log(`     ${s.content}`);
  }

  // 证明向量确实落到了 SQLite memory_vectors 表（而非 InMemory 兜底）
  if ((process.env.VECTOR_STORE ?? "") === "sqlite") {
    const vrows = await db.select().from(memoryVectors).where(eq(memoryVectors.user_id, userId));
    console.log(`\n【SQLite 向量库 memory_vectors】${vrows.length} 行`);
    for (const v of vrows) {
      console.log(`  L${v.layer} ${v.category} dim=${v.dim} bytes=${(v.vector as Buffer).length} current=${v.is_current}`);
    }
  }

  // 4. RAG 检索：模拟下一轮提问，看召回 + 注入 prompt 块
  section("Step 3：RAG 检索 + prompt 注入块");
  for (const q of ["我之前的感情经历是怎样的？", "我现在工作压力大吗？", "帮我看看运势"]) {
    const mem = await retrieveMemory(userId, q);
    const block = buildMemoryPromptBlock(mem);
    console.log(`\n查询: ${q}`);
    console.log(`  scope=${mem.scope}  命中 hits=${mem.hits.length}  persona=${mem.personaText ? "有" : "无"}`);
    for (const h of mem.hits) {
      console.log(`    · L${h.layer} ${h.category} ${h.is_current ? "[当前]" : "[历史]"} score=${h.score.toFixed(3)} ${h.text}`);
    }
    console.log("  ── 注入 system prompt 的记忆块 ──");
    console.log(block ? block.split("\n").map((l) => "  " + l).join("\n") : "  (空)");
  }

  closeDb();

  // 清理 throwaway DB（默认 tmp 文件才删，避免误删 dev.db）
  if ((process.env.DATABASE_URL ?? "").includes("tmp-memory-validate")) {
    const f = path.resolve(process.cwd(), "tmp-memory-validate.db");
    for (const ext of ["", "-wal", "-shm"]) if (existsSync(f + ext)) unlinkSync(f + ext);
    console.log("\n已清理 throwaway DB");
  }
  section("完成");
}

main().catch((e) => {
  console.error("验证脚本失败:", e);
  closeDb();
  process.exit(1);
});
