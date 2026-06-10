import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryStates } from "@/lib/db/schema";
import { mergePersona } from "../repo/persona";

/**
 * 第一层 30 天人格沉淀（需求文档 §四.3 / 规则4）。
 * 仅扫第三层存量结构化状态，零额外 LLM token：找出长期重复、稳定出现的状态碎片
 * （同 user+dimension+content 出现 ≥ 阈值次），作为稳定特质增量补充进第一层人格画像。
 */
const STABLE_REPEAT_THRESHOLD = 3;

export async function memoryL1DistillTask(): Promise<void> {
  const db = getDb();
  const stable = await db
    .select({
      user_id: memoryStates.user_id,
      dimension: memoryStates.dimension,
      content: memoryStates.content,
      cnt: sql<number>`count(*)`,
    })
    .from(memoryStates)
    .groupBy(memoryStates.user_id, memoryStates.dimension, memoryStates.content)
    .having(sql`count(*) >= ${STABLE_REPEAT_THRESHOLD}`);

  // 按用户聚合增量
  const byUser = new Map<string, Record<string, string[]>>();
  for (const row of stable) {
    const cat = `长期稳定特质·${row.dimension}`;
    const delta = byUser.get(row.user_id) ?? {};
    delta[cat] = [...(delta[cat] ?? []), row.content];
    byUser.set(row.user_id, delta);
  }

  let updated = 0;
  for (const [userId, delta] of byUser) {
    try {
      await mergePersona(userId, delta);
      updated++;
    } catch (e) {
      console.error("[memory][l1-distill] persona 沉淀失败", e);
    }
  }

  console.info(`[cron][memory-l1-distill] stableGroups=${stable.length} usersUpdated=${updated}`);
}
