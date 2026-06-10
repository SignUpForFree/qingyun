import "server-only";
import type { MemoryHit, RecallScope } from "../types";
import {
  isMemoryEnabled,
  RECALL_TOP_K,
  MEMORY_PROMPT_CHAR_BUDGET,
} from "../config";
import { getEmbeddingProvider } from "../embedding/provider";
import { getVectorStore, type VectorSearchHit } from "../vector/store";
import { getEventsByIds } from "../repo/events";
import { getStatesByIds } from "../repo/states";
import { getPersona, personaToText } from "../repo/persona";
import { classifyRecallScope } from "./classify";

export interface RetrievedMemory {
  personaText: string;
  hits: MemoryHit[];
  scope: RecallScope;
}

const EMPTY: RetrievedMemory = { personaText: "", hits: [], scope: "generic" };

/**
 * RAG 检索：第一层 persona 始终加载 + 第二/三层向量召回 + 状态后置过滤。
 * MEMORY_ENABLED 未开 / 出错时返回空，绝不阻塞主链路。
 */
export async function retrieveMemory(
  userId: string,
  query: string,
): Promise<RetrievedMemory> {
  if (!isMemoryEnabled()) return EMPTY;
  try {
    const scope = classifyRecallScope(query);
    const personaText = personaToText(await getPersona(userId));

    const embedder = getEmbeddingProvider();
    const store = getVectorStore();
    await store.ensureReady(embedder.dim);
    const [vector] = await embedder.embed([query]);

    // current 场景屏蔽历史；past / generic 全量召回，再在排序里兼顾
    const onlyCurrent = scope === "current";
    const raw = await store.search(vector, RECALL_TOP_K, { userId, onlyCurrent });

    const hits = await hydrate(raw);
    const ranked = rankByScope(hits, scope);
    return { personaText, hits: ranked, scope };
  } catch (e) {
    console.error("[memory] retrieveMemory 失败", e);
    return EMPTY;
  }
}

/** 用 SQLite 回填命中条目的可读文本（向量库只存标量元数据） */
async function hydrate(raw: VectorSearchHit[]): Promise<MemoryHit[]> {
  const eventIds = raw.filter((r) => r.meta.layer === 2).map((r) => r.meta.mem_id);
  const stateIds = raw.filter((r) => r.meta.layer === 3).map((r) => r.meta.mem_id);
  const [events, states] = await Promise.all([
    getEventsByIds(eventIds),
    getStatesByIds(stateIds),
  ]);
  const eventText = new Map(events.map((e) => [e.id, `${e.title}：${e.summary}`]));
  const stateText = new Map(states.map((s) => [s.id, s.content]));

  const out: MemoryHit[] = [];
  for (const r of raw) {
    const text =
      r.meta.layer === 2 ? eventText.get(r.meta.mem_id) : stateText.get(r.meta.mem_id);
    if (!text) continue; // SQLite 已删 / 不一致 → 跳过
    out.push({ ...r.meta, score: r.score, text });
  }
  return out;
}

/** 按 scope 调整排序：generic 把当前生效条目轻微置顶 */
function rankByScope(hits: MemoryHit[], scope: RecallScope): MemoryHit[] {
  if (scope !== "generic") return hits;
  return [...hits].sort((a, b) => {
    const ca = a.is_current ? 1 : 0;
    const cb = b.is_current ? 1 : 0;
    if (ca !== cb) return cb - ca;
    return b.score - a.score;
  });
}

/**
 * 把检索结果拼成注入 system prompt 的记忆块（带字符预算）。
 * 返回空串表示无可注入记忆（调用方应跳过注入）。
 */
export function buildMemoryPromptBlock(mem: RetrievedMemory): string {
  const sections: string[] = [];
  if (mem.personaText.trim()) {
    sections.push(`【用户长期人格画像】\n${mem.personaText.trim()}`);
  }
  if (mem.hits.length > 0) {
    let budget = MEMORY_PROMPT_CHAR_BUDGET;
    const lines: string[] = [];
    for (const h of mem.hits) {
      const tag = h.layer === 2 ? "重大事件" : "过往状态";
      const cur = h.is_current ? "[当前]" : "[历史]";
      const line = `- ${cur}（${h.category}·${tag}）${h.text}`;
      if (line.length > budget) break;
      budget -= line.length;
      lines.push(line);
    }
    if (lines.length > 0) {
      sections.push(`【与本次相关的历史记忆】\n${lines.join("\n")}`);
    }
  }
  if (sections.length === 0) return "";
  return `${sections.join("\n\n")}\n\n请结合以上用户长期记忆，给出更懂用户、千人千面的解读。`;
}
