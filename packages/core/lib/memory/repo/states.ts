import "server-only";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryStates, type MemoryState } from "@/lib/db/schema";
import type { ExtractedState } from "../types";
import { upsertText } from "../vector/store";

/**
 * 第三层全周期状态：全量永久、无过期。
 * 状态迭代时旧条目翻 is_current=false 并 superseded_by 指向新条目（不删除，完整留存演变链路）。
 */
export async function appendState(
  userId: string,
  st: ExtractedState,
  sourceRef?: string,
): Promise<string> {
  const db = getDb();
  const [row] = await db
    .insert(memoryStates)
    .values({
      user_id: userId,
      dimension: st.dimension,
      content: st.content,
      emotion: st.emotion ?? null,
      period_label: st.periodLabel ?? null,
      is_current: st.isCurrent,
      source_ref: sourceRef ?? null,
      vector_status: "pending",
    })
    .returning({ id: memoryStates.id });
  const id = row!.id;

  // 新状态生效 → 同 dimension 的旧当前状态降级为历史，并标记被取代（排除刚插入的这条）
  if (st.isCurrent) {
    await db
      .update(memoryStates)
      .set({ is_current: false, superseded_by: id })
      .where(
        and(
          eq(memoryStates.user_id, userId),
          eq(memoryStates.dimension, st.dimension),
          eq(memoryStates.is_current, true),
          ne(memoryStates.id, id),
        ),
      );
  }

  await syncStateVector(id, userId, st);
  return id;
}

async function syncStateVector(id: string, userId: string, st: ExtractedState): Promise<void> {
  const db = getDb();
  const text = `${st.content}${st.emotion ? "（情绪：" + st.emotion + "）" : ""}`;
  try {
    await upsertText(text, {
      mem_id: id,
      user_id: userId,
      layer: 3,
      category: st.dimension,
      status_tag: st.isCurrent ? "current" : "history",
      is_current: st.isCurrent,
      created_ts: Date.now(),
    });
    await db.update(memoryStates).set({ vector_status: "synced" }).where(eq(memoryStates.id, id));
  } catch (e) {
    console.error("[memory] state 向量写入失败", e);
    await db.update(memoryStates).set({ vector_status: "failed" }).where(eq(memoryStates.id, id));
  }
}

export async function getStatesByIds(ids: string[]): Promise<MemoryState[]> {
  if (ids.length === 0) return [];
  const db = getDb();
  return db.select().from(memoryStates).where(inArray(memoryStates.id, ids));
}

export async function listStates(userId: string, limit = 200): Promise<MemoryState[]> {
  const db = getDb();
  return db
    .select()
    .from(memoryStates)
    .where(eq(memoryStates.user_id, userId))
    .orderBy(desc(memoryStates.created_at))
    .limit(limit);
}

export async function listStatesNeedingVector(limit = 100): Promise<MemoryState[]> {
  const db = getDb();
  return db
    .select()
    .from(memoryStates)
    .where(inArray(memoryStates.vector_status, ["pending", "failed"]))
    .limit(limit);
}
