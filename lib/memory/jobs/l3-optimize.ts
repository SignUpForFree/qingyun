import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryStates, memoryEvents } from "@/lib/db/schema";
import { getEmbeddingProvider } from "../embedding/provider";
import { getVectorStore } from "../vector/store";

/**
 * 第三层 7 天状态优化（需求文档 §六.1 / 规则9）。
 * 仅扫存量结构化数据，零额外 LLM token：
 *   1. 合并 100% 完全重复碎片（同 user+dimension+content）：保留最早一条，其余删除 + 删向量
 *   2. 向量补偿：把 vector_status=pending/failed 的 events/states 重新写入 Milvus
 *
 * 严格遵守"去重不去历史、不删任何有效（差异化）内容"，只清理完全一致的冗余。
 */
export async function memoryL3OptimizeTask(): Promise<void> {
  await dedupExactDuplicateStates();
  await compensateVectors();
}

async function dedupExactDuplicateStates(): Promise<void> {
  const db = getDb();
  // 找出完全重复组（同 user+dimension+content 出现 >1 次）
  const dupGroups = await db
    .select({
      user_id: memoryStates.user_id,
      dimension: memoryStates.dimension,
      content: memoryStates.content,
      cnt: sql<number>`count(*)`,
    })
    .from(memoryStates)
    .groupBy(memoryStates.user_id, memoryStates.dimension, memoryStates.content)
    .having(sql`count(*) > 1`);

  const store = getVectorStore();
  let removed = 0;

  for (const g of dupGroups) {
    const rows = await db
      .select({ id: memoryStates.id, created_at: memoryStates.created_at })
      .from(memoryStates)
      .where(
        and(
          eq(memoryStates.user_id, g.user_id),
          eq(memoryStates.dimension, g.dimension),
          eq(memoryStates.content, g.content),
        ),
      )
      .orderBy(memoryStates.created_at);
    // 保留最早一条，其余删除（完全一致 → 无信息损失）
    const toDelete = rows.slice(1).map((r) => r.id);
    if (toDelete.length === 0) continue;
    for (const id of toDelete) {
      await db.delete(memoryStates).where(eq(memoryStates.id, id));
    }
    try {
      await store.remove(toDelete);
    } catch (e) {
      console.error("[memory][l3-optimize] 删向量失败", e);
    }
    removed += toDelete.length;
  }

  console.info(`[cron][memory-l3-optimize] dedup removed=${removed} groups=${dupGroups.length}`);
}

/** 双写补偿：重新把待同步的向量写入 Milvus */
async function compensateVectors(): Promise<void> {
  const db = getDb();
  const embedder = getEmbeddingProvider();
  const store = getVectorStore();
  await store.ensureReady(embedder.dim);

  const pendingStates = await db
    .select()
    .from(memoryStates)
    .where(sql`${memoryStates.vector_status} in ('pending','failed')`)
    .limit(200);
  for (const s of pendingStates) {
    try {
      const [vector] = await embedder.embed([s.content]);
      await store.upsert([
        {
          vector,
          meta: {
            mem_id: s.id,
            user_id: s.user_id,
            layer: 3,
            category: s.dimension,
            status_tag: s.is_current ? "current" : "history",
            is_current: s.is_current,
            created_ts: Date.parse(s.created_at) || Date.now(),
          },
        },
      ]);
      await db.update(memoryStates).set({ vector_status: "synced" }).where(eq(memoryStates.id, s.id));
    } catch {
      /* 下次再补 */
    }
  }

  const pendingEvents = await db
    .select()
    .from(memoryEvents)
    .where(sql`${memoryEvents.vector_status} in ('pending','failed')`)
    .limit(200);
  for (const ev of pendingEvents) {
    try {
      const text = `${ev.title}。${ev.summary}`;
      const [vector] = await embedder.embed([text]);
      await store.upsert([
        {
          vector,
          meta: {
            mem_id: ev.id,
            user_id: ev.user_id,
            layer: 2,
            category: ev.event_type,
            status_tag: ev.status_tag,
            is_current: ev.is_current,
            created_ts: Date.parse(ev.created_at) || Date.now(),
          },
        },
      ]);
      await db.update(memoryEvents).set({ vector_status: "synced" }).where(eq(memoryEvents.id, ev.id));
    } catch {
      /* 下次再补 */
    }
  }

  console.info(
    `[cron][memory-l3-optimize] vector compensate states=${pendingStates.length} events=${pendingEvents.length}`,
  );
}
