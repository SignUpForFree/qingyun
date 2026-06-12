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

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 重试 Milvus 冷启动瞬态错误：刚 createCollection 后，proxy 的 collection meta 缓存
 * 在数据路径（upsert/insert）上需要额外几秒才传播，期间报 "can't find collection" /
 * "collection not loaded" / IndexNotExist。这些都是可自愈的瞬态，退避重试即可；
 * 非瞬态错误（schema 不匹配等）立即抛出，不空转。
 */
async function withTransientRetry<T>(fn: () => Promise<T>, tries = 6): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const reason = String((e as any)?.reason ?? (e as Error)?.message ?? e);
      const transient =
        /can't find collection|collection not found|not loaded|IndexNotExist|index not found/i.test(
          reason,
        );
      if (!transient) throw e;
      await sleep(500 * (i + 1));
    }
  }
  throw lastErr;
}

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

    // 冷启动幂等三步：建表 → 建索引 → load。每步独立检查，避免「建表后 createIndex
    // 因 collection 尚未传播到 data/query node 报 can't find collection → 索引永久缺失
    // → 后续 load/search 全部 IndexNotExist」的竞态（Milvus createCollection 在 master
    // 返回后仍需短暂传播）。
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
      await this.waitCollectionVisible(client);
    }

    // 建索引独立于「建表 if」之外做幂等检查：即便上次建表后建索引失败，这次也能补建。
    if (!(await this.hasVectorIndex(client))) {
      await client.createIndex({
        collection_name: this.collection,
        field_name: "vector",
        index_type: "HNSW",
        metric_type: "COSINE",
        params: { M: 16, efConstruction: 200 },
      });
    }
    await this.waitIndexBuilt(client);

    await client.loadCollectionSync({ collection_name: this.collection });
    this.ready = true;
  }

  /** createCollection 在 master 返回后，等 hasCollection 真为 true（传播到 proxy） */
  private async waitCollectionVisible(client: any, tries = 40): Promise<void> {
    for (let i = 0; i < tries; i++) {
      const h = await client.hasCollection({ collection_name: this.collection }).catch(() => null);
      if (h?.value) return;
      await sleep(250);
    }
  }

  private async hasVectorIndex(client: any): Promise<boolean> {
    const desc = await client
      .describeIndex({ collection_name: this.collection })
      .catch(() => null);
    return (desc?.index_descriptions?.length ?? 0) > 0;
  }

  /** createIndex 返回后索引在后台构建；load 需索引就绪，先轮询到 Finished 再 load */
  private async waitIndexBuilt(client: any, tries = 120): Promise<void> {
    for (let i = 0; i < tries; i++) {
      const desc = await client
        .describeIndex({ collection_name: this.collection })
        .catch(() => null);
      const descs: any[] = desc?.index_descriptions ?? [];
      // SDK 版本字段差异：state / indexState 任一为 Finished 即可
      if (
        descs.length > 0 &&
        descs.every((d) => d.state === "Finished" || d.indexState === "Finished")
      ) {
        return;
      }
      await sleep(500);
    }
  }

  async upsert(entries: VectorEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const client = await this.getClient();
    await withTransientRetry(() =>
      client.upsert({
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
      }),
    );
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
      // 强一致：保证刚 upsert 的记忆当轮即可召回。记忆检索是低 QPS、单用户过滤的小查询，
      // 用 Strong 换确定性远比默认 Bounded 的"几秒后才可见"安全（避免新写入的事件/状态漏召回）。
      consistency_level: "Strong",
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
