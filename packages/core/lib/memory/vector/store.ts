import type { MemoryVectorMeta } from "../types";
import { getMilvusConfig } from "../config";
import { getEmbeddingProvider } from "../embedding/provider";
import { SqliteVectorStore } from "./sqlite";

/** 写入向量库的单条记录 */
export interface VectorEntry {
  vector: number[];
  meta: MemoryVectorMeta;
}

/** ANN 过滤条件 */
export interface VectorSearchFilter {
  userId: string;
  /** 限定层级 */
  layer?: 2 | 3;
  /** 限定 category（event_type / dimension） */
  category?: string;
  /** true → 仅当前生效（规则8 current 检索） */
  onlyCurrent?: boolean;
}

export interface VectorSearchHit {
  meta: MemoryVectorMeta;
  score: number;
}

/**
 * 向量库抽象。SQLite 仍是结构化真相源，这里只负责 embedding 的 ANN 检索。
 * 未配置 Milvus 时退化为进程内 InMemoryVectorStore（dev / 单测可端到端跑通）。
 */
export interface VectorStore {
  ensureReady(dim: number): Promise<void>;
  upsert(entries: VectorEntry[]): Promise<void>;
  search(
    vector: number[],
    topK: number,
    filter: VectorSearchFilter,
  ): Promise<VectorSearchHit[]>;
  remove(memIds: string[]): Promise<void>;
}

let cached: VectorStore | null = null;

/**
 * 选择向量库后端：
 *   VECTOR_STORE=sqlite  → SQLite BLOB + Node cosine（资源轻量，生产默认推荐）
 *   VECTOR_STORE=milvus  → Milvus ANN（需 MILVUS_ADDRESS + ≥4G 内存）
 *   VECTOR_STORE=memory  → 进程内 Map（dev / 单测）
 * 未显式指定时：配了 MILVUS_ADDRESS 走 milvus，否则退回 memory（保持单测旧行为；
 * 生产/开发要持久化向量须显式 VECTOR_STORE=sqlite）。
 */
function resolveVectorStoreKind(): "sqlite" | "milvus" | "memory" {
  const explicit = process.env.VECTOR_STORE?.trim();
  if (explicit === "sqlite" || explicit === "milvus" || explicit === "memory") {
    return explicit;
  }
  return getMilvusConfig() ? "milvus" : "memory";
}

export function getVectorStore(): VectorStore {
  if (cached) return cached;
  switch (resolveVectorStoreKind()) {
    case "milvus":
      // 延迟到运行时再加载 Milvus 实现，避免无 SDK 时 import 失败
      cached = new LazyMilvusStore();
      break;
    case "sqlite":
      cached = new SqliteVectorStore();
      break;
    default:
      cached = new InMemoryVectorStore();
  }
  return cached;
}

export function resetVectorStore(): void {
  cached = null;
}

/** 进程内向量库：cosine 暴力检索，仅用于 dev / 单测 / 降级兜底 */
export class InMemoryVectorStore implements VectorStore {
  private readonly rows = new Map<string, VectorEntry>();

  async ensureReady(): Promise<void> {
    /* no-op */
  }

  async upsert(entries: VectorEntry[]): Promise<void> {
    for (const e of entries) this.rows.set(e.meta.mem_id, e);
  }

  async remove(memIds: string[]): Promise<void> {
    for (const id of memIds) this.rows.delete(id);
  }

  async search(
    vector: number[],
    topK: number,
    filter: VectorSearchFilter,
  ): Promise<VectorSearchHit[]> {
    const hits: VectorSearchHit[] = [];
    for (const { vector: v, meta } of this.rows.values()) {
      if (meta.user_id !== filter.userId) continue;
      if (filter.layer && meta.layer !== filter.layer) continue;
      if (filter.category && meta.category !== filter.category) continue;
      if (filter.onlyCurrent && !meta.is_current) continue;
      hits.push({ meta, score: cosine(vector, v) });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, topK);
  }
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** 懒加载 Milvus 实现的代理：首次调用时动态 import lib/memory/vector/milvus */
class LazyMilvusStore implements VectorStore {
  private impl: VectorStore | null = null;

  private async load(): Promise<VectorStore> {
    if (this.impl) return this.impl;
    try {
      const mod = await import("./milvus");
      this.impl = mod.createMilvusStore();
    } catch (e) {
      console.error("[memory] Milvus 初始化失败，降级为内存向量库", e);
      this.impl = new InMemoryVectorStore();
    }
    return this.impl;
  }

  async ensureReady(dim: number): Promise<void> {
    return (await this.load()).ensureReady(dim);
  }
  async upsert(entries: VectorEntry[]): Promise<void> {
    return (await this.load()).upsert(entries);
  }
  async search(
    vector: number[],
    topK: number,
    filter: VectorSearchFilter,
  ): Promise<VectorSearchHit[]> {
    return (await this.load()).search(vector, topK, filter);
  }
  async remove(memIds: string[]): Promise<void> {
    return (await this.load()).remove(memIds);
  }
}

/** 便捷：把文本向量化后写入（events/states repo 调用） */
export async function upsertText(
  text: string,
  meta: MemoryVectorMeta,
): Promise<void> {
  const embedder = getEmbeddingProvider();
  const store = getVectorStore();
  await store.ensureReady(embedder.dim);
  const [vector] = await embedder.embed([text]);
  await store.upsert([{ vector, meta }]);
}
