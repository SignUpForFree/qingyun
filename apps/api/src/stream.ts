import type { Context } from "hono";

/**
 * 统一流式协议：同一份事件流，按客户端能力以两种线缆格式输出。
 *   - SSE（H5 / 浏览器）：event: x\ndata: {...}\n\n     —— EventSource / fetch reader
 *   - NDJSON（小程序 enableChunked）：{"type":"x","data":...}\n —— onChunkReceived 逐行解析
 *
 * 事件类型与单体 lib/chat/sse.ts 对齐：meta/token/card/progress/retract/done/error。
 * 客户端通过 Accept 头或 ?format=ndjson 协商；小程序 stream.js 两种都能解析。
 */
export type StreamFormat = "sse" | "ndjson";

export type StreamEvent =
  | "meta"
  | "token"
  | "card"
  | "progress"
  | "retract"
  | "done"
  | "error";

export function negotiateFormat(c: Context): StreamFormat {
  const q = new URL(c.req.url).searchParams.get("format");
  if (q === "ndjson") return "ndjson";
  if (q === "sse") return "sse";
  const accept = c.req.header("accept") ?? "";
  if (accept.includes("application/x-ndjson") || accept.includes("application/json")) {
    return "ndjson";
  }
  return "sse";
}

const ENCODER = new TextEncoder();

export interface StreamSink {
  format: StreamFormat;
  headers: Record<string, string>;
  /** 把一个事件编码成字节帧 */
  frame(event: StreamEvent, data: unknown): Uint8Array;
  /** 保活帧（SSE 注释 / NDJSON 空对象）；分块流防代理切连 */
  heartbeat(): Uint8Array;
}

export function makeSink(format: StreamFormat): StreamSink {
  if (format === "ndjson") {
    return {
      format,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
      frame: (event, data) => ENCODER.encode(JSON.stringify({ type: event, data }) + "\n"),
      heartbeat: () => ENCODER.encode(JSON.stringify({ type: "ping" }) + "\n"),
    };
  }
  return {
    format,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
    frame: (event, data) => ENCODER.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
    heartbeat: () => ENCODER.encode(`: ping\n\n`),
  };
}

/** 安全 enqueue：流被 cancel 后吞掉异常 */
export function safeEnqueue(
  controller: ReadableStreamDefaultController<Uint8Array>,
  chunk: Uint8Array,
): boolean {
  try {
    controller.enqueue(chunk);
    return true;
  } catch {
    return false;
  }
}
