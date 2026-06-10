import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { messages } from "@/lib/db/schema";
import { isMemoryEnabled, EXTRACT_MIN_ROUNDS } from "../config";
import { runExtraction } from "./service";

/** 占卜类意图：任意一次完成即满足萃取触发条件 */
const DIVINATION_INTENTS = new Set(["divination", "dream", "bazi", "meihua"]);

/**
 * 是否触发统一萃取（需求文档 §四.1）：
 *   - 有效轮次 ≥ EXTRACT_MIN_ROUNDS（默认 5），或
 *   - 完成任一占卜/解梦/八字/梅花行为
 */
export function shouldExtract(args: {
  userMsgCount: number;
  lastIntent: string | null;
}): boolean {
  if (args.lastIntent && DIVINATION_INTENTS.has(args.lastIntent)) return true;
  return args.userMsgCount >= EXTRACT_MIN_ROUNDS;
}

/**
 * 会话结束后的萃取入口（挂在 chat route 的 finally）。
 * 全程不抛、不阻塞主链路；MEMORY_ENABLED 未开时直接 no-op。
 */
export async function maybeExtract(args: {
  conversationId: string;
  lastIntent: string | null;
}): Promise<void> {
  if (!isMemoryEnabled()) return;
  try {
    const db = getDb();
    const userMsgs = await db
      .select({ role: messages.role })
      .from(messages)
      .where(eq(messages.conversation_id, args.conversationId));
    const userMsgCount = userMsgs.filter((m) => m.role === "user").length;

    if (!shouldExtract({ userMsgCount, lastIntent: args.lastIntent })) return;
    await runExtraction(args.conversationId);
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[memory] maybeExtract 失败", e);
    }
  }
}
