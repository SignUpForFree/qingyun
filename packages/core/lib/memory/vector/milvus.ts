/* eslint-disable @typescript-eslint/no-explicit-any */
import type { MemoryVectorMeta } from "../types";
import { getMilvusConfig } from "../config";
import type {
  VectorEntry,
  VectorSearchFilter,
  VectorSearchHit,
  VectorStore,
} from "./store";

/**
 * Milvus standalone 向量库实现。
 *
 * 依赖 @zilliz/milvus2-sdk-node（可选依赖）。用变量形式的 dynamic import 让
 * tsc 把它当 any，从而在未安装 SDK 时仍可通过 typecheck；运行时由
 * LazyMilvusStore 捕获异常降级为内存库。
 *
 * Collection schema（与 lib/memory/types.ts MemoryVectorMeta 对齐）：
 *   mem_id     VarChar  primary key
 *   vector     FloatVector(dim)
 *   user_id    VarChar
 *   layer      Int8       (2 | 3)
 *   category   VarChar
 *   status_tag VarChar
 *   is_current Bool
 *   created_ts Int64
 * 索引：HNSW / COSINE
 */

const SDK_SPECIFIER = "@zilliz/milvus2-sdk-node";

export function createMilvusStore(): VectorStore {
  return new MilvusVectorStore();
}

class MilvusVectorStore implements VectorStore {
  private client: any = null;
  private ready = false;
  private readonly collection: string;

  constructor() {
    const cfg = getMilvusConfig();
    if (!cfg) throw new Error("MILVUS_ADDRESS 未配置");
    this.collection = cfg.collection;
  }

  private async getClient(): Promise<any> {
    if (this.client) return this.client;
    const cfg = getMilvusConfig();
    if (!cfg) throw new Error("MILVUS_ADDRESS 未配置");
    // 变量 specifier + ignore 魔法注释 → tsc/bundler 都不解析，未安装 SDK 时
    // 编译与 next build 均不报错；运行时缺失由 LazyMilvusStore 捕获降级内存库
    const mod: any = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ SDK_SPECIFIER);
    const MilvusClient = mod.MilvusClient ?? mod.default?.MilvusClient;
    this.client = new MilvusClient({
      address: cfg.address,
      token: cfg.token,
      username: cfg.username,
      password: cfg.password,
      database: cfg.database,
    });
    return this.client;
  }

  async ensureReady(dim: number): Promise<void> {
    if (this.ready) return;
    const client = await this.getClient();
    const mod: any = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ SDK_SPECIFIER);
    const DataType = mod.DataType ?? mod.default?.DataType;

    const has = await client.hasCollection({ collection_name: this.collection });
    if (!has.value) {
      await client.createCollection({
        collection_name: this.collection,
        fields: [
          { name: "mem_id", data_type: DataType.VarChar, is_primary_key: true, max_length: 64 },
          { name: "vector", data_type: DataType.FloatVector, dim },
          { name: "user_id", data_type: DataType.VarChar, max_length: 64 },
          { name: "layer", data_type: DataType.Int8 },
          { name: "category", data_type: DataType.VarChar, max_length: 64 },
          { name: "status_tag", data_type: DataType.VarChar, max_length: 32 },
          { name: "is_current", data_type: DataType.Bool },
          { name: "created_ts", data_type: DataType.Int64 },
        ],
      });
      await client.createIndex({
        collection_name: this.collection,
        field_name: "vector",
        index_type: "HNSW",
        metric_type: "COSINE",
        params: { M: 16, efConstruction: 200 },
      });
    }
    await client.loadCollectionSync({ collection_name: this.collection });
    this.ready = true;
  }

  async upsert(entries: VectorEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const client = await this.getClient();
    await client.upsert({
      collection_name: this.collection,
      data: entries.map((e) => ({
        mem_id: e.meta.mem_id,
        vector: e.vector,
        user_id: e.meta.user_id,
        layer: e.meta.layer,
        category: e.meta.category,
        status_tag: e.meta.status_tag,
        is_current: e.meta.is_current,
        created_ts: e.meta.created_ts,
      })),
    });
  }

  async remove(memIds: string[]): Promise<void> {
    if (memIds.length === 0) return;
    const client = await this.getClient();
    const list = memIds.map((id) => `"${id}"`).join(",");
    await client.deleteEntities({
      collection_name: this.collection,
      filter: `mem_id in [${list}]`,
    });
  }

  async search(
    vector: number[],
    topK: number,
    filter: VectorSearchFilter,
  ): Promise<VectorSearchHit[]> {
    const client = await this.getClient();
    const exprs: string[] = [`user_id == "${filter.userId}"`];
    if (filter.layer) exprs.push(`layer == ${filter.layer}`);
    if (filter.category) exprs.push(`category == "${filter.category}"`);
    if (filter.onlyCurrent) exprs.push(`is_current == true`);

    const res = await client.search({
      collection_name: this.collection,
      data: [vector],
      limit: topK,
      filter: exprs.join(" && "),
      output_fields: ["mem_id", "user_id", "layer", "category", "status_tag", "is_current", "created_ts"],
    });

    const results: any[] = res.results ?? [];
    return results.map((r) => ({
      score: r.score,
      meta: {
        mem_id: r.mem_id,
        user_id: r.user_id,
        layer: Number(r.layer) as MemoryVectorMeta["layer"],
        category: r.category,
        status_tag: r.status_tag,
        is_current: Boolean(r.is_current),
        created_ts: Number(r.created_ts),
      },
    }));
  }
}
