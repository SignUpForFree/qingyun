import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryStates, memoryEvents } from "@/lib/db/schema";
import { appendEvent } from "../repo/events";

/**
 * 第二层 7 天智能补漏（需求文档 §四.3 / 规则4）。
 * 仅扫第三层存量结构化状态，零额外 LLM token：用关键词识别"重大事件"信号，
 * 把尚未被第二层收录的重大状态终审归档到第二层，解决 AI 瞬时漏判。
 *
 * 保守策略：只对命中强信号关键词、且第二层同 dimension 暂无对应条目的当前状态补建。
 */
const MAJOR_SIGNALS: Array<{ kw: RegExp; eventType: string }> = [
  { kw: /(离婚|分手|失恋|婚变|出轨|被辜负)/, eventType: "感情" },
  { kw: /(失业|被裁|裁员|离职|创业失败|转行|破产)/, eventType: "事业" },
  { kw: /(破产|负债|巨额亏损|爆仓|血本无归)/, eventType: "财运" },
  { kw: /(重病|住院|抑郁|确诊|手术|长期失眠)/, eventType: "健康" },
  { kw: /(去世|离世|重大变故|车祸|意外)/, eventType: "人生变故" },
];

/** dimension → 第二层 event_type 映射兜底 */
function detectMajor(content: string): string | null {
  for (const s of MAJOR_SIGNALS) {
    if (s.kw.test(content)) return s.eventType;
  }
  return null;
}

export async function memoryL2BackfillTask(): Promise<void> {
  const db = getDb();
  // 近 30 天的当前生效状态作为补漏候选（避免全表扫历史）
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const candidates = await db
    .select()
    .from(memoryStates)
    .where(and(eq(memoryStates.is_current, true), sql`${memoryStates.created_at} >= ${since}`))
    .limit(500);

  let archived = 0;
  for (const st of candidates) {
    const eventType = detectMajor(st.content);
    if (!eventType) continue;

    // 第二层是否已有该用户该类型的相近事件（用 summary 完全包含粗判，避免重复归档）
    const existing = await db
      .select({ id: memoryEvents.id })
      .from(memoryEvents)
      .where(
        and(
          eq(memoryEvents.user_id, st.user_id),
          eq(memoryEvents.event_type, eventType),
          eq(memoryEvents.summary, st.content),
        ),
      )
      .limit(1);
    if (existing[0]) continue;

    try {
      await appendEvent(st.user_id, {
        eventType,
        title: st.content.slice(0, 20),
        summary: st.content,
        coreImpact: undefined,
        statusTag: "ongoing",
        isCurrent: st.is_current,
      });
      archived++;
    } catch (e) {
      console.error("[memory][l2-backfill] 归档失败", e);
    }
  }

  console.info(`[cron][memory-l2-backfill] candidates=${candidates.length} archived=${archived}`);
}
