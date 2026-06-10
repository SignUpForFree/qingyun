import { getEmbeddingConfig, type EmbeddingConfig } from "../config";

/**
 * Embedding provider 抽象：把"文本 → 向量"统一收口，方便切换
 *   - tei      自建 HuggingFace text-embeddings-inference（推荐，bge-m3 1024 维）
 *   - gateway  走 OpenAI 兼容 embedding 接口（复用 AI 网关）
 *   - mock     确定性 hash 向量（dev / 单测，无外部依赖）
 */
export interface EmbeddingProvider {
  readonly dim: number;
  /** 批量向量化；返回顺序与入参一致 */
  embed(texts: string[]): Promise<number[][]>;
}

let cached: EmbeddingProvider | null = null;

export function getEmbeddingProvider(): EmbeddingProvider {
  if (cached) return cached;
  const cfg = getEmbeddingConfig();
  cached = createEmbeddingProvider(cfg);
  return cached;
}

export function resetEmbeddingProvider(): void {
  cached = null;
}

export function createEmbeddingProvider(cfg: EmbeddingConfig): EmbeddingProvider {
  switch (cfg.kind) {
    case "tei":
      // 动态 require 避免在 mock 场景拉无谓依赖
      // （实现都是纯 fetch，无 native 依赖，直接 import 即可）
      return new TeiEmbeddingProvider(cfg);
    case "gateway":
      return new GatewayEmbeddingProvider(cfg);
    case "mock":
    default:
      return new MockEmbeddingProvider(cfg.dim);
  }
}

/**
 * TEI / OpenAI 兼容 embedding：POST {baseUrl}/embeddings
 * 兼容两种返回：OpenAI 风格 { data: [{ embedding }] } 与 TEI 原生 number[][]
 */
class TeiEmbeddingProvider implements EmbeddingProvider {
  readonly dim: number;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly model: string;

  constructor(cfg: EmbeddingConfig) {
    if (!cfg.baseUrl) {
      throw new Error("EMBEDDING_BASE_URL 未配置（EMBEDDING_KIND=tei 必填）");
    }
    this.dim = cfg.dim;
    this.baseUrl = cfg.baseUrl.replace(/\/$/, "");
    this.apiKey = cfg.apiKey;
    this.model = cfg.model ?? "bge-m3";
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await fetch(`${this.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify({ model: this.model, input: texts }),
    });
    if (!res.ok) {
      throw new Error(`embedding 服务返回 ${res.status}: ${await res.text().catch(() => "")}`);
    }
    const json = (await res.json()) as
      | { data?: Array<{ embedding: number[] }> }
      | number[][];
    if (Array.isArray(json)) return json;
    const data = json.data ?? [];
    return data.map((d) => d.embedding);
  }
}

/**
 * 走 AI 网关的 OpenAI 兼容 embedding（与 TEI 同协议，只是默认带 apiKey）
 * 占位：与 TeiEmbeddingProvider 复用同一 HTTP 形态。
 */
class GatewayEmbeddingProvider extends TeiEmbeddingProvider {}

/**
 * 确定性 mock：基于字符 hash 生成单位向量，相同文本永远得到相同向量。
 * 仅用于 dev / 单测，让检索链路可端到端跑通而不依赖外部服务。
 */
export class MockEmbeddingProvider implements EmbeddingProvider {
  constructor(readonly dim: number) {}

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.hashVec(t));
  }

  private hashVec(text: string): number[] {
    const v = new Array<number>(this.dim).fill(0);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      v[code % this.dim] += ((code % 17) - 8) / 8;
    }
    // L2 normalize（cosine 检索用单位向量）
    let norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    if (norm === 0) norm = 1;
    return v.map((x) => x / norm);
  }
}
