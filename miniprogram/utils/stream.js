/**
 * stream.js — 微信小程序流式对话（替代 SSE）
 *
 * 小程序不支持 EventSource/SSE，但 wx.request 自基础库 2.20.1 起支持
 * `enableChunked: true` + requestTask.onChunkReceived，按 HTTP chunked 分块
 * 增量接收响应体。本工具复用后端**现有 SSE 帧协议**（event: x\ndata: {...}\n\n），
 * 在客户端自行做跨 chunk 缓冲 + 帧解析，无需后端改动。
 *
 * 同时兼容 NDJSON 行协议（每行一个 {"type":"token",...}），便于后端未来切换。
 *
 * 用法：
 *   const task = streamChat({
 *     baseUrl, path: "/api/chat", jwt,
 *     body: { conversationId, text },
 *     onEvent: (evt) => {...},   // {type, data}
 *     onDone: () => {...},
 *     onError: (err) => {...},
 *   });
 *   // 取消：task.abort();
 */

function decodeChunk(arrayBuffer) {
  // 小程序无 TextDecoder（部分基础库有）；优先用，缺失时退回手写 UTF-8 解码
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8").decode(new Uint8Array(arrayBuffer));
  }
  return utf8Decode(new Uint8Array(arrayBuffer));
}

function utf8Decode(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b >= 0xc0 && b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (b >= 0xe0 && b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f),
      );
    } else {
      // 4 字节（emoji 等）→ 代理对
      const cp =
        ((b & 0x07) << 18) |
        ((bytes[i++] & 0x3f) << 12) |
        ((bytes[i++] & 0x3f) << 6) |
        (bytes[i++] & 0x3f);
      const c = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff));
    }
  }
  return out;
}

/** 解析一个 SSE 帧块（以空行分隔）→ {type, data} 或 null */
function parseSseBlock(block) {
  let event = "message";
  const dataLines = [];
  const lines = block.split("\n");
  for (const line of lines) {
    if (line.startsWith(":")) continue; // 注释 / heartbeat
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (dataLines.length === 0) return null;
  const raw = dataLines.join("\n");
  let data = raw;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    /* 保留原文 */
  }
  return { type: event, data };
}

function streamChat(opts) {
  const url = (opts.baseUrl || "") + opts.path;
  const header = { "content-type": "application/json", Accept: "text/event-stream" };
  if (opts.jwt) header.Authorization = "Bearer " + opts.jwt;

  let buffer = "";
  let finished = false;
  const onEvent = opts.onEvent || function () {};
  const onDone = opts.onDone || function () {};
  const onError = opts.onError || function () {};

  const finish = (err) => {
    if (finished) return;
    finished = true;
    if (err) onError(err);
    else onDone();
  };

  const task = wx.request({
    url,
    method: "POST",
    data: opts.body || {},
    header,
    enableChunked: true,
    timeout: opts.timeout || 60000,
    fail(err) {
      finish(err || new Error("stream failed"));
    },
    complete() {
      // 处理收尾残留
      flush(true);
      finish();
    },
  });

  function flush(isEnd) {
    // SSE：以空行（\n\n）切帧；兼容 \r\n\r\n
    let sep;
    while ((sep = findSep(buffer)) >= 0) {
      const block = buffer.slice(0, sep.idx);
      buffer = buffer.slice(sep.idx + sep.len);
      dispatch(block);
    }
    // NDJSON 兜底：若无 SSE 分隔但有整行 JSON
    if (isEnd && buffer.trim()) {
      dispatch(buffer);
      buffer = "";
    }
  }

  function findSep(s) {
    const a = s.indexOf("\n\n");
    const b = s.indexOf("\r\n\r\n");
    if (a < 0 && b < 0) return -1;
    if (b < 0 || (a >= 0 && a < b)) return { idx: a, len: 2 };
    return { idx: b, len: 4 };
  }

  function dispatch(block) {
    const trimmed = block.trim();
    if (!trimmed) return;
    let evt = null;
    if (trimmed.indexOf("event:") === 0 || trimmed.indexOf("data:") === 0) {
      evt = parseSseBlock(trimmed);
    } else {
      // NDJSON：整块当一个 JSON
      try {
        evt = JSON.parse(trimmed);
        if (evt && !evt.type && evt.event) evt = { type: evt.event, data: evt.data };
      } catch (e) {
        return;
      }
    }
    if (!evt) return;
    if (evt.type === "done") {
      finish();
      return;
    }
    if (evt.type === "error") {
      finish(new Error((evt.data && evt.data.message) || "stream error"));
      return;
    }
    onEvent(evt);
  }

  if (task && typeof task.onChunkReceived === "function") {
    task.onChunkReceived((res) => {
      buffer += decodeChunk(res.data);
      flush(false);
    });
  } else {
    // 基础库过旧不支持分块：交由调用方降级到 /api/chat/sync
    finish(new Error("CHUNKED_UNSUPPORTED"));
  }

  return {
    abort() {
      try {
        task && task.abort();
      } catch (e) {
        /* ignore */
      }
    },
  };
}

module.exports = { streamChat };
