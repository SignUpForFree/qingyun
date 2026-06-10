import { desc, eq } from "drizzle-orm";
import type { ModelMessage } from "ai";
import { getDb } from "@/lib/db/client";
import { conversations, messages } from "@/lib/db/schema";
import { chat } from "@/lib/ai/client";
import { buildPromptMessages, K_RECENT } from "@/lib/ai/summarizer";
import { SYSTEM_PROMPT } from "@/lib/chat/router";
import { finalizeAiText } from "@/lib/safety/stream-output";
import { CONTENT_BLOCKED_CODE } from "@qingyun/content-safety";

export interface SyncChatReplyResult {
  assistant: string;
  tokens: number;
  retracted: boolean;
  code?: typeof CONTENT_BLOCKED_CODE;
  message?: string;
}

/**
 * 非流式 chat 回复 — 供小程序等不支持 SSE 的客户端
 */
export async function syncChatReply(args: {
  conversationId: string;
  userId: string;
  text: string;
}): Promise<SyncChatReplyResult> {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, args.conversationId))
    .limit(1);

  const recentRows = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversation_id, args.conversationId))
    .orderBy(desc(messages.created_at))
    .limit(K_RECENT + 1);

  const recentExclSelf = recentRows
    .slice(1)
    .reverse()
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  const prompt = buildPromptMessages({
    systemPrompt: SYSTEM_PROMPT,
    summary: conv?.summary ?? null,
    recent: recentExclSelf,
    userText: args.text,
  });

  const modelMessages: ModelMessage[] = prompt
    .slice(1)
    .map((m) => ({ role: m.role, content: m.content }) as ModelMessage);

  const result = await chat({
    messages: modelMessages,
    systemPrompt: SYSTEM_PROMPT,
    stream: false,
    meta: { conversationId: args.conversationId, userId: args.userId },
  });

  const finalized = finalizeAiText(result.text, { scope: "core" });
  if (finalized.retracted) {
    return {
      assistant: "",
      tokens: result.tokensUsed,
      retracted: true,
      code: CONTENT_BLOCKED_CODE,
      message: "这条回复暂时无法展示，请换个说法试试。",
    };
  }

  const content = finalized.text ?? "(无内容)";
  await db.insert(messages).values({
    conversation_id: args.conversationId,
    role: "assistant",
    content,
    intent: "chat",
    tokens_used: result.tokensUsed,
  });

  return {
    assistant: content,
    tokens: result.tokensUsed,
    retracted: false,
  };
}
