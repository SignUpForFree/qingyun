import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryVectors } from "@/lib/db/schema";
import type { MemoryVectorMeta } from "../types";
import type {
  VectorEntry,
  VectorSearchFilter,
  VectorSearchHit,
  VectorStore,
} from "./store";

/**
 * SQLite 向量库后端（资源轻量，替代 Milvus）。
 *
 * 把 embedding 以 Float32 小端字节存进 memory_vectors.vector BLOB，检索时按 user_id
 * （+ layer/category/onlyCurrent）SQL 过滤后，在 Node 内做 cosine 暴力打分。单用户记忆
 * 行数量级很小（事件+状态几十~几百条），暴力检索完全够用，且零额外内存/外部服务。
 *
 * 与 Milvus 实现共享 VectorStore 接口，工厂按 VECTOR_STORE 选择，业务层无感知。
 */
export class SqliteVectorStore implements VectorStore {
  async ensureReady(): Promise<void> {
    /* 表由 migration 0006 建好，无需运行时建表 */
  }

  async upsert(entries: VectorEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const db = getDb();
    for (const e of entries) {
      const row = {
        mem_id: e.meta.mem_id,
        user_id: e.meta.user_id,
        layer: e.meta.layer,
        category: e.meta.category,
        status_tag: e.meta.status_tag,
        is_current: e.meta.is_current,
        created_ts: e.meta.created_ts,
        dim: e.vector.length,
        vector: encodeVector(e.vector),
      };
      await db
        .insert(memoryVectors)
        .values(row)
        .onConflictDoUpdate({
          target: memoryVectors.mem_id,
          set: {
            user_id: row.user_id,
            layer: row.layer,
            category: row.category,
            status_tag: row.status_tag,
            is_current: row.is_current,
            created_ts: row.created_ts,
            dim: row.dim,
            vector: row.vector,
          },
        });
    }
  }

  async remove(memIds: string[]): Promise<void> {
    if (memIds.length === 0) return;
    const db = getDb();
    await db.delete(memoryVectors).where(inArray(memoryVectors.mem_id, memIds));
  }

  async search(
    vector: number[],
    topK: number,
    filter: VectorSearchFilter,
  ): Promise<VectorSearchHit[]> {
    const db = getDb();
    const conds = [eq(memoryVectors.user_id, filter.userId)];
    if (filter.layer) conds.push(eq(memoryVectors.layer, filter.layer));
    if (filter.category) conds.push(eq(memoryVectors.category, filter.category));
    if (filter.onlyCurrent) conds.push(eq(memoryVectors.is_current, true));

    const rows = await db
      .select()
      .from(memoryVectors)
      .where(and(...conds));

    const q = Float32Array.from(vector);
    const hits: VectorSearchHit[] = [];
    for (const r of rows) {
      const v = decodeVector(r.vector as Buffer | Uint8Array);
      // 维度不一致（换过 embedding 模型）→ 跳过，避免脏分
      if (v.length !== q.length) continue;
      const meta: MemoryVectorMeta = {
        mem_id: r.mem_id,
        user_id: r.user_id,
        layer: r.layer as MemoryVectorMeta["layer"],
        category: r.category,
        status_tag: r.status_tag,
        is_current: r.is_current,
        created_ts: r.created_ts,
      };
      hits.push({ meta, score: cosine(q, v) });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, topK);
  }
}

export function createSqliteVectorStore(): VectorStore {
  return new SqliteVectorStore();
}

function encodeVector(vec: number[]): Buffer {
  const f = Float32Array.from(vec);
  return Buffer.from(f.buffer, f.byteOffset, f.byteLength);
}

function decodeVector(buf: Buffer | Uint8Array): Float32Array {
  // 复制成对齐的 ArrayBuffer，避免 BLOB 起始字节非 4 对齐时 Float32Array 构造抛错
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4));
}

function cosine(a: Float32Array, b: Float32Array): number {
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
