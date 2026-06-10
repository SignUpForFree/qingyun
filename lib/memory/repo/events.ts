import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryEvents, type MemoryEvent } from "@/lib/db/schema";
import type { ExtractedEvent } from "../types";
import { upsertText } from "../vector/store";

/**
 * 第二层重大事件：append-only 时序堆叠（规则7）。
 * 同类事件多次发生一律新增独立条目；状态变更只翻 is_current / status_tag。
 */
export async function appendEvent(
  userId: string,
  ev: ExtractedEvent,
): Promise<string> {
  const db = getDb();
  // 新事件若标记为当前生效，则把同 event_type 旧的当前事件降级为历史（不删除）
  if (ev.isCurrent) {
    await db
      .update(memoryEvents)
      .set({ is_current: false })
      .where(
        and(
          eq(memoryEvents.user_id, userId),
          eq(memoryEvents.event_type, ev.eventType),
          eq(memoryEvents.is_current, true),
        ),
      );
  }
  const [row] = await db
    .insert(memoryEvents)
    .values({
      user_id: userId,
      event_type: ev.eventType,
      title: ev.title,
      summary: ev.summary,
      core_impact: ev.coreImpact ?? null,
      start_time: ev.startTime ?? null,
      end_time: ev.endTime ?? null,
      status_tag: ev.statusTag,
      is_current: ev.isCurrent,
      vector_status: "pending",
    })
    .returning({ id: memoryEvents.id });

  const id = row!.id;
  await syncEventVector(id, userId, ev);
  return id;
}

/** 把事件写入向量库；失败标记 vector_status=failed 待 cron 重试 */
async function syncEventVector(id: string, userId: string, ev: ExtractedEvent): Promise<void> {
  const db = getDb();
  const text = `${ev.title}。${ev.summary}${ev.coreImpact ? "。影响：" + ev.coreImpact : ""}`;
  try {
    await upsertText(text, {
      mem_id: id,
      user_id: userId,
      layer: 2,
      category: ev.eventType,
      status_tag: ev.statusTag,
      is_current: ev.isCurrent,
      created_ts: Date.now(),
    });
    await db.update(memoryEvents).set({ vector_status: "synced" }).where(eq(memoryEvents.id, id));
  } catch (e) {
    console.error("[memory] event 向量写入失败", e);
    await db.update(memoryEvents).set({ vector_status: "failed" }).where(eq(memoryEvents.id, id));
  }
}

export async function getEventsByIds(ids: string[]): Promise<MemoryEvent[]> {
  if (ids.length === 0) return [];
  const db = getDb();
  return db.select().from(memoryEvents).where(inArray(memoryEvents.id, ids));
}

export async function listEvents(userId: string, limit = 50): Promise<MemoryEvent[]> {
  const db = getDb();
  return db
    .select()
    .from(memoryEvents)
    .where(eq(memoryEvents.user_id, userId))
    .orderBy(desc(memoryEvents.created_at))
    .limit(limit);
}

/** 取所有向量待重试的行（cron 补偿用） */
export async function listEventsNeedingVector(limit = 100): Promise<MemoryEvent[]> {
  const db = getDb();
  return db
    .select()
    .from(memoryEvents)
    .where(inArray(memoryEvents.vector_status, ["pending", "failed"]))
    .limit(limit);
}
