import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";
import { chat } from "@/lib/ai/client";
import { EXTRACTION_SYSTEM_PROMPT, buildExtractionUserPrompt } from "./prompt";
import { parseExtraction } from "./schema";
import { dispatchExtraction, type DispatchCounts } from "./dispatch";
import { getLastCursor, hasExtraction, recordExtraction } from "../repo/extractions";

export interface ExtractionRunResult {
  status: "ok" | "skipped" | "error";
  cursor: number;
  counts?: DispatchCounts;
}

/**
 * 对单个会话执行一次统一萃取（单次 LLM、三层分流、幂等）。
 *
 * 幂等：以"当前消息总数"为 cursor，若该 cursor 已萃取过则 skip。
 * 增量：只把上次 cursor 之后的新消息送入 LLM（最多回看 6000 字）。
 */
export async function runExtraction(conversationId: string): Promise<ExtractionRunResult> {
  const db = getDb();

  const [conv] = await db
    .select({ user_id: conversations.user_id })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!conv) return { status: "skipped", cursor: 0 };

  const allMsgs = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversation_id, conversationId))
    .orderBy(asc(messages.created_at))
    .limit(1000);

  const cursor = allMsgs.length;
  if (await hasExtraction(conversationId, cursor)) {
    return { status: "skipped", cursor };
  }

  const lastCursor = await getLastCursor(conversationId);
  const newMsgs = allMsgs.slice(lastCursor);
  if (newMsgs.length === 0) {
    await recordExtraction({ conversationId, cursor, status: "skipped" });
    return { status: "skipped", cursor };
  }

  const transcript = newMsgs
    .map((m) => `${m.role === "user" ? "用户" : "AI"}: ${m.content}`)
    .join("\n")
    .slice(-6000);

  try {
    const ai = await chat({
      systemPrompt: EXTRACTION_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildExtractionUserPrompt(transcript) }],
      stream: false,
      thinking: "enabled",
      meta: { conversationId, userId: "memory-extractor" },
    });

    const result = parseExtraction(ai.text);
    const counts = await dispatchExtraction(conv.user_id, result, conversationId);
    await recordExtraction({
      conversationId,
      cursor,
      status: "ok",
      rawOutput: ai.text.slice(0, 8000),
    });
    return { status: "ok", cursor, counts };
  } catch (e) {
    console.error("[memory] runExtraction 失败", e);
    await recordExtraction({ conversationId, cursor, status: "error" });
    return { status: "error", cursor };
  }
}
