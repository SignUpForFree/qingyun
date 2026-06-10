import "server-only";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { messages, profiles } from "@/lib/db/schema";
import { checkHardBlock } from "@/lib/safety/guard-result";
import { collectStreamText } from "@/lib/ai/collect-stream-text";
import { chat } from "@/lib/ai/client";
import { finalizeStreamedAiText } from "@/lib/safety/stream-output";
import { frame, heartbeat, safeEnqueue, SSE_HEADERS } from "@/lib/chat/sse";
import { serializeJson } from "@/lib/db/json";
import {
  bumpConversationActivity,
  enforceRateLimit,
  jsonError,
  parseJsonBody,
  requireAiGateway,
  requireConversationOwned,
} from "@/lib/chat/route-helpers";
import { buildDreamPrompt, extractDreamSections } from "@/lib/ai/prompts/dream-interpret";

/**
 * /api/divination/dream — 解梦 fast / precise 双模 (M2.18)
 * 核心逻辑（供 Next 与独立后端共用）。userId 由各框架解析后传入。
 */

const HEARTBEAT_MS = 25_000;

const fastSchema = z.object({
  conversationId: z.string().min(1).nullish(),
  mode: z.literal("fast"),
  dream: z.string().trim().min(1).max(1000),
});

const preciseSchema = z.object({
  conversationId: z.string().min(1).nullish(),
  mode: z.literal("precise"),
  core: z.string().trim().min(1).max(500),
  emotion: z.string().trim().min(1).max(200),
  reality: z.string().trim().max(200).optional().default(""),
  special: z.string().trim().max(200).optional().default(""),
});

const bodySchema = z.discriminatedUnion("mode", [fastSchema, preciseSchema]);

export async function handleDreamTurn(req: Request, userId: string): Promise<Response> {
  const body = await parseJsonBody(req, bodySchema);
  if (body.error) return body.error;
  const data = body.data;
  const conversationId = data.conversationId;
  if (!conversationId) {
    return jsonError("conversationId 必填（请先发起一条文本消息再使用解梦按钮）", 400);
  }

  const safetyText =
    data.mode === "fast"
      ? data.dream
      : [data.core, data.emotion, data.reality, data.special].join("\n");
  if (checkHardBlock({ text: safetyText })) {
    return jsonError("检测到您提交的内容包含敏感或违规信息，请修改后重试", 400);
  }

  const aiGate = requireAiGateway();
  if (aiGate) return aiGate;
  const limited = await enforceRateLimit(userId, "dream", "解梦 AI");
  if (limited) return limited;

  const db = getDb();
  const ownedFail = await requireConversationOwned(db, conversationId, userId);
  if (ownedFail) return ownedFail;

  // 需求：梦境内容有效性校验 — 快速模式至少 2 字
  if (data.mode === "fast") {
    const dream = data.dream.trim();
    if (dream.length < 2) {
      return jsonError("您描述的梦境内容无效或不够详细，请详细描述真实梦境，以便我能为您详细精准解读梦境", 400);
    }
  }

  const { systemPrompt: sysPrompt, userPrompt } = buildDreamPrompt({
    mode: data.mode,
    dream: data.mode === "fast" ? data.dream : undefined,
    core: data.mode === "precise" ? data.core : undefined,
    emotion: data.mode === "precise" ? data.emotion : undefined,
    reality: data.mode === "precise" ? data.reality : undefined,
    special: data.mode === "precise" ? data.special : undefined,
    baziHint: await getBaziHint(userId),
  });
  const userText =
    data.mode === "fast"
      ? data.dream
      : [
          `核心场景：${data.core}`,
          `情绪感受：${data.emotion}`,
          data.reality ? `现实关联：${data.reality}` : "",
          data.special ? `特殊符号：${data.special}` : "",
        ]
          .filter(Boolean)
          .join("\n");

  await db.insert(messages).values({
    conversation_id: conversationId,
    role: "user",
    content: userText,
    intent: "dream",
  });

  const sse = new ReadableStream<Uint8Array>({
    async start(controller) {
      let heartbeatId: ReturnType<typeof setInterval> | null = setInterval(() => {
        safeEnqueue(controller, heartbeat());
      }, HEARTBEAT_MS);

      const stopHeartbeat = () => {
        if (heartbeatId) {
          clearInterval(heartbeatId);
          heartbeatId = null;
        }
      };

      safeEnqueue(
        controller,
        frame("meta", {
          conversationId: conversationId,
          intent: "dream",
          mode: data.mode,
          source: "dream_api",
        }),
      );

      let progressPct = 5;
      const progressTimer = setInterval(() => {
        progressPct = Math.min(progressPct + 12, 88);
        safeEnqueue(
          controller,
          frame("progress", { stage: "dream_ai", percent: progressPct }),
        );
      }, 10_000);

      try {
        const emitToken = (chunk: string) => {
          safeEnqueue(controller, frame("token", chunk));
        };

        safeEnqueue(
          controller,
          frame("progress", { stage: "dream_ai", percent: progressPct }),
        );

        const { text: aiText, tokens, finishReason } = await runDreamAiStream(
          sysPrompt,
          userPrompt,
          emitToken,
        );

        const finalized = finalizeStreamedAiText(controller, aiText, {
          scope: "divination",
          sanitizeOptions: { preserveMarkdown: true },
        });
        if (finalized.retracted) return;
        const finalText = (finalized.text ?? "").trim();

        if (!finalText) {
          console.warn("[dream] empty AI output", {
            finishReason,
            tokens,
            conversationId,
            mode: data.mode,
          });
          safeEnqueue(
            controller,
            frame("error", {
              message: "解梦解读未能生成，请检查 AI 网关配置或稍后重试",
              code: "ai_empty",
              retryable: true,
            }),
          );
          return;
        }

        const cardMeta =
          data.mode === "fast"
            ? { ui: "dream_result_fast" as const, summary: finalText }
            : (() => {
                const sections = extractDreamSections(finalText);
                if (process.env.NODE_ENV !== "production") {
                  console.log("[dream precise] sections:", JSON.stringify({
                    empathy: sections.empathy?.slice(0, 40),
                    zhouGong: sections.threeViews.zhouGong?.slice(0, 40),
                    coreMeaning: sections.coreMeaning?.slice(0, 40),
                    suggestions: sections.suggestions?.length,
                    subconsciousMsg: sections.subconsciousMsg?.slice(0, 40),
                    conclusion: sections.conclusion?.slice(0, 40),
                  }));
                }
                return {
                  ui: "dream_result_precise" as const,
                  empathy: sections.empathy,
                  threeViews: sections.threeViews,
                  coreMeaning: sections.coreMeaning,
                  suggestions: sections.suggestions,
                  subconsciousMsg: sections.subconsciousMsg,
                  conclusion: sections.conclusion,
                  summary: finalText.slice(0, 200),
                };
              })();

        const [card] = await db
          .insert(messages)
          .values({
            conversation_id: conversationId,
            role: "assistant",
            content: finalText,
            intent: "dream",
            metadata: serializeJson(cardMeta),
            tokens_used: tokens,
          })
          .returning();

        safeEnqueue(
          controller,
          frame("card", {
            id: card?.id,
            role: "assistant",
            content: finalText,
            metadata: serializeJson(cardMeta),
          }),
        );

        await bumpConversationActivity(db, conversationId, "dream");

        safeEnqueue(controller, frame("done", {}));
      } catch (e) {
        if (process.env.NODE_ENV !== "production") {
          console.error("/api/divination/dream 失败", e);
        }
        const isTimeout = e instanceof Error && /timeout|abort/i.test(e.message);
        safeEnqueue(
          controller,
          frame("error", {
            message: isTimeout ? "AI 演算超时，请重试" : "AI 卡了一下，请稍后再试",
            code: isTimeout ? "ai_timeout" : "unknown",
            retryable: true,
          }),
        );
      } finally {
        clearInterval(progressTimer);
        stopHeartbeat();
        try {
          controller.close();
        } catch {
          /* 已 close 不致命 */
        }
      }
    },
  });

  return new Response(sse, { headers: SSE_HEADERS });
}

const DREAM_MAX_OUTPUT_TOKENS = 1_200;
const DREAM_TIMEOUT_MS = Math.max(
  90_000,
  Number(process.env.AI_DREAM_TIMEOUT_MS ?? process.env.AI_TIMEOUT_MS ?? 60_000),
);

async function runDreamAiStream(
  systemPrompt: string,
  userPrompt: string,
  onToken: (chunk: string) => void,
): Promise<{ text: string; tokens: number; finishReason?: string }> {
  const messagesArr = [{ role: "user" as const, content: userPrompt }];
  const chatOpts = {
    systemPrompt,
    messages: messagesArr,
    thinking: "disabled" as const,
    maxOutputTokens: DREAM_MAX_OUTPUT_TOKENS,
    timeoutMs: DREAM_TIMEOUT_MS,
  };

  try {
    const stream = await chat({ ...chatOpts, stream: true });
    const result = await collectStreamText(
      {
        textStream: stream.textStream,
        text: stream.text,
        fullStream: stream.fullStream,
        usage: stream.usage,
        finishReason: stream.finishReason,
      },
      onToken,
    );
    if (result.text.trim()) return result;
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") throw e;
    if (process.env.NODE_ENV !== "production") {
      console.warn("[dream] stream timeout/abort, non-stream retry");
    }
  }

  const retry = await chat({ ...chatOpts, stream: false });
  if (retry.text.trim()) {
    onToken(retry.text);
    return {
      text: retry.text.trim(),
      tokens: retry.tokensUsed,
      finishReason: "stop",
    };
  }

  return { text: "", tokens: 0, finishReason: "empty" };
}

async function getBaziHint(userId: string): Promise<string | undefined> {
  try {
    const db = getDb();
    const [profile] = await db
      .select({
        gender: profiles.gender,
        birth_date: profiles.birth_date,
        birth_time: profiles.birth_time,
        bazi_pillars: profiles.bazi_pillars,
      })
      .from(profiles)
      .where(eq(profiles.user_id, userId))
      .limit(1);
    if (!profile) return undefined;

    const parts: string[] = [];
    if (profile.birth_date) parts.push(`出生日期：${profile.birth_date}`);
    if (profile.birth_time) parts.push(`出生时辰：${profile.birth_time}`);
    if (profile.gender) parts.push(`性别：${profile.gender === "male" ? "男" : profile.gender === "female" ? "女" : ""}`);

    if (profile.bazi_pillars) {
      try {
        const cached = JSON.parse(profile.bazi_pillars) as { pillars?: { year?: { gan?: string; zhi?: string }; month?: { gan?: string; zhi?: string }; day?: { gan?: string; zhi?: string }; hour?: { gan?: string; zhi?: string } } };
        if (cached.pillars) {
          const p = cached.pillars;
          parts.push(`八字：${p.year?.gan ?? ""}${p.year?.zhi ?? ""} ${p.month?.gan ?? ""}${p.month?.zhi ?? ""} ${p.day?.gan ?? ""}${p.day?.zhi ?? ""} ${p.hour?.gan ?? ""}${p.hour?.zhi ?? ""}`);
        }
      } catch { /* 坏 JSON 跳过 */ }
    }

    return parts.length > 0 ? parts.join("，") : undefined;
  } catch {
    return undefined;
  }
}
