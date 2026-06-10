/**
 * 四层长期记忆系统配置（env 读取 + 特性开关）
 *
 * 整个记忆系统默认 **关闭**（MEMORY_ENABLED 未设为 "1"），未开启时：
 *   - 萃取触发 maybeExtract() 直接 no-op
 *   - 检索 retrieveMemory() 返回空，prompt 注入块为空字符串
 *   - cron job 注册但跑空
 * 这样在 Milvus / embedding 服务未就绪时，主链路完全不受影响。
 */

function env(key: string): string | undefined {
  const v = process.env[key]?.trim();
  return v ? v : undefined;
}

/** 记忆系统总开关。线上接好 Milvus + embedding 后置 MEMORY_ENABLED=1 */
export function isMemoryEnabled(): boolean {
  return env("MEMORY_ENABLED") === "1";
}

/** Milvus 连接配置；address 为空 → 视为未配置，向量层降级为空检索 */
export interface MilvusConfig {
  address: string;
  token?: string;
  username?: string;
  password?: string;
  database?: string;
  collection: string;
}

export function getMilvusConfig(): MilvusConfig | null {
  const address = env("MILVUS_ADDRESS");
  if (!address) return null;
  return {
    address,
    token: env("MILVUS_TOKEN"),
    username: env("MILVUS_USERNAME"),
    password: env("MILVUS_PASSWORD"),
    database: env("MILVUS_DATABASE"),
    collection: env("MILVUS_COLLECTION") ?? "qingyun_memory",
  };
}

export type EmbeddingKind = "tei" | "gateway" | "mock";

export interface EmbeddingConfig {
  kind: EmbeddingKind;
  /** TEI / OpenAI 兼容 embedding 服务 base url（如 http://embedding:8080） */
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  /** 向量维度（必须与 Milvus collection 一致；bge-m3=1024） */
  dim: number;
}

export function getEmbeddingConfig(): EmbeddingConfig {
  const kind = (env("EMBEDDING_KIND") as EmbeddingKind | undefined) ?? "mock";
  const dim = Number(env("EMBEDDING_DIM") ?? 1024);
  return {
    kind,
    baseUrl: env("EMBEDDING_BASE_URL"),
    apiKey: env("EMBEDDING_API_KEY"),
    model: env("EMBEDDING_MODEL") ?? "bge-m3",
    dim: Number.isFinite(dim) && dim > 0 ? dim : 1024,
  };
}

/** 检索召回条数上限（向量 ANN topK） */
export const RECALL_TOP_K = Number(env("MEMORY_RECALL_TOP_K") ?? 8);
/** 注入 prompt 的记忆片段最大字符预算 */
export const MEMORY_PROMPT_CHAR_BUDGET = Number(env("MEMORY_PROMPT_CHAR_BUDGET") ?? 1500);
/** 触发统一萃取的最小有效轮次 */
export const EXTRACT_MIN_ROUNDS = Number(env("MEMORY_EXTRACT_MIN_ROUNDS") ?? 5);
