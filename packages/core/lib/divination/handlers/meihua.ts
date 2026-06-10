import "server-only";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conversations, messages, profiles } from "@/lib/db/schema";
import { chat } from "@/lib/ai/client";
import { frame, heartbeat, safeEnqueue, SSE_HEADERS } from "@/lib/chat/sse";
import { serializeJson } from "@/lib/db/json";
import { meihuaProvider } from "@/lib/divination-providers";
import {
  buildMeihuaPrompt,
  formatGregorianDateTime,
} from "@/lib/ai/prompts/meihua-interpret";
import { finalizeStreamedAiText } from "@/lib/safety/stream-output";
import { buildMeihuaResultCardMeta } from "@/lib/meihua/card-meta";
import {
  bumpConversationActivity,
  enforceRateLimit,
  guardHardBlock,
  jsonError,
  parseJsonBody,
  requireConversationOwned,
} from "@/lib/chat/route-helpers";

/**
 * /api/divination/meihua — 梅花易数 (M2.20)
 * 核心逻辑（供 Next 与独立后端共用）。userId 由各框架解析后传入。
 */

const HEARTBEAT_MS = 25_000;

const VALID_NUMBER = z.number().int().min(1);

// CLAUDE.md 第 1 条：ChatWindow 首次会话 convId 为 null，必须 .nullish()
const bodySchema = z.object({
  conversationId: z.string().min(1).nullish(),
  profileId: z.string().min(1).optional(),
  numbers: z.array(VALID_NUMBER).min(1).max(3).optional(),
  userQuestion: z.string().trim().max(200).optional(),
});

export async function handleMeihuaTurn(req: Request, userId: string): Promise<Response> {
  const body = await parseJsonBody(req, bodySchema);
  if (body.error) return body.error;
  const data = body.data;
  const conversationId = data.conversationId;
  if (!conversationId) {
    return jsonError("conversationId 必填（请先发起一条文本消息再使用梅花按钮）", 400);
  }

  const limited = await enforceRateLimit(userId, "meihua", "梅花 AI 解卦");
  if (limited) return limited;

  const db = getDb();
  const ownedFail = await requireConversationOwned(db, conversationId, userId);
  if (ownedFail) return ownedFail;

  // ============ Branch A: 仅 conversationId — 列档案 / 引导建档 ============
  if (!data.profileId) {
    const userProfiles = await db
      .select({
        id: profiles.id,
        nickname: profiles.nickname,
        isDefault: profiles.is_default,
        gender: profiles.gender,
        birthDate: profiles.birth_date,
      })
      .from(profiles)
      .where(eq(profiles.user_id, userId));

    if (userProfiles.length === 0) {
      const cardMeta = {
        ui: "bazi_quick_form" as const,
        fields: ["gender", "birth_time", "birth_place"],
        reason: "起梅花卦先要档案信息，做好后回来报数。",
      };
      const [card] = await db
        .insert(messages)
        .values({
          conversation_id: conversationId,
          role: "assistant",
          content: "起梅花卦先要您的档案，请填一下",
          intent: "meihua",
          metadata: serializeJson(cardMeta),
        })
        .returning();
      return Response.json({
        step: "quick_form_needed",
        card: {
          id: card?.id,
          role: "assistant",
          content: "起梅花卦先要您的档案，请填一下",
          metadata: serializeJson(cardMeta),
        },
      });
    }

    const bound = await db
      .select({ profile_id: conversations.profile_id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    const boundId = bound[0]?.profile_id;
    const boundExists = boundId ? userProfiles.some((p) => p.id === boundId) : false;

    if (userProfiles.length === 1 || boundExists) {
      const onlyId = boundExists ? boundId! : userProfiles[0]!.id;
      const cardMeta = {
        ui: "meihua_number_input" as const,
        profileId: onlyId,
        numberCount: 3,
      };
      const [card] = await db
        .insert(messages)
        .values({
          conversation_id: conversationId,
          role: "assistant",
          content: "",
          intent: "meihua",
          metadata: serializeJson(cardMeta),
        })
        .returning();
      return Response.json({
        step: "number_input",
        profileId: onlyId,
        card: {
          id: card?.id,
          role: "assistant",
          content: "",
          metadata: serializeJson(cardMeta),
        },
      });
    }

    const cardMeta = {
      ui: "profile_picker" as const,
      intent: "meihua" as const,
      profiles: userProfiles.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        isDefault: Boolean(p.isDefault),
        gender: (p.gender ?? "other") as "male" | "female" | "other",
        birthDate: p.birthDate ?? undefined,
      })),
      conversationId: conversationId,
      allowAddNew: true,
    };
    const [card] = await db
      .insert(messages)
      .values({
        conversation_id: conversationId,
        role: "assistant",
        content: "用谁的档案起卦？",
        intent: "meihua",
        metadata: serializeJson(cardMeta),
      })
      .returning();
    return Response.json({
      step: "profile_picker",
      card: {
        id: card?.id,
        role: "assistant",
        content: "用谁的档案起卦？",
        metadata: serializeJson(cardMeta),
      },
    });
  }

  // 校验 profile 属于当前用户（B/C 都需要）
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, data.profileId), eq(profiles.user_id, userId)))
    .limit(1);
  if (!profile) return jsonError("档案不存在或无权限", 404);

  // ============ Branch B: profileId 但无 numbers → meihua_number_input 卡 ============
  if (!data.numbers || data.numbers.length === 0) {
    const cardMeta = {
      ui: "meihua_number_input" as const,
      profileId: data.profileId,
      numberCount: 3,
    };
    const [card] = await db
      .insert(messages)
      .values({
        conversation_id: conversationId,
        role: "assistant",
        content: "",
        intent: "meihua",
        metadata: serializeJson(cardMeta),
      })
      .returning();
    return Response.json({
      step: "number_input",
      card: {
        id: card?.id,
        role: "assistant",
        content: "",
        metadata: serializeJson(cardMeta),
      },
    });
  }

  // ============ Branch C: profileId + numbers → 起卦 + SSE 流 ============
  if (data.userQuestion) {
    const safetyFail = guardHardBlock({ text: data.userQuestion });
    if (safetyFail) return safetyFail;
  }

  const profileId = data.profileId;
  const numbers = data.numbers;
  const userQuestion = data.userQuestion ?? "";

  const v2 = await meihuaProvider.cast({
    numbers,
    userQuestion,
    profile: {
      id: profile.id,
      gender: profile.gender,
      birth_date: profile.birth_date,
      birth_time: profile.birth_time,
      bazi_pillars: profile.bazi_pillars,
    },
  });

  const ac = new AbortController();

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
          intent: "meihua",
          profileId,
          numbers,
          source: "meihua_api",
        }),
      );

      safeEnqueue(controller, frame("progress", { stage: "computing", percent: 20 }));

      const measuredAtText = formatGregorianDateTime();
      const shellMeta = buildMeihuaResultCardMeta({
        v2,
        profileId,
        numbers,
        userQuestion,
        measuredAtText,
        aiText: "",
      });

      let cardMessageId: string | undefined;
      try {
        const [shellRow] = await db
          .insert(messages)
          .values({
            conversation_id: conversationId,
            role: "assistant",
            content: "",
            intent: "meihua",
            metadata: serializeJson(shellMeta),
            profile_id_used: profileId,
          })
          .returning();
        cardMessageId = shellRow?.id;
      } catch (insertErr) {
        if (process.env.NODE_ENV !== "production") {
          console.error("[meihua] shell card insert failed", insertErr);
        }
      }

      if (cardMessageId) {
        safeEnqueue(
          controller,
          frame("card", {
            id: cardMessageId,
            role: "assistant",
            content: "",
            metadata: serializeJson(shellMeta),
          }),
        );
      }

      let aiText = "";
      let tokens = 0;

      try {
        const { systemPrompt, userPrompt } = buildMeihuaPrompt({
          result: v2,
          userQuestion,
          numbers,
          measuredAtText,
        });

        safeEnqueue(controller, frame("progress", { stage: "streaming", percent: 40 }));

        const stream = await chat({
          systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
          stream: true,
          thinking: "enabled",
          meta: { conversationId: conversationId, userId },
          abortSignal: ac.signal,
        });

        for await (const chunk of stream.textStream) {
          aiText += chunk;
          if (!safeEnqueue(controller, frame("token", chunk))) break;
        }
        try {
          tokens = (await stream.usage).totalTokens ?? 0;
        } catch {
          /* usage 不致命 */
        }

        const finalized = finalizeStreamedAiText(controller, aiText, {
          scope: "divination",
          sanitizeOptions: { preserveMarkdown: true },
        });
        if (finalized.retracted) return;
        const finalText = finalized.text ?? "(AI 卦辞未生成)";

        const cardMeta = buildMeihuaResultCardMeta({
          v2,
          profileId,
          numbers,
          userQuestion,
          measuredAtText,
          aiText: finalText,
        });

        if (cardMessageId) {
          await db
            .update(messages)
            .set({
              content: finalText,
              metadata: serializeJson(cardMeta),
              tokens_used: tokens,
            })
            .where(eq(messages.id, cardMessageId));
        } else {
          const [card] = await db
            .insert(messages)
            .values({
              conversation_id: conversationId,
              role: "assistant",
              content: finalText,
              intent: "meihua",
              metadata: serializeJson(cardMeta),
              tokens_used: tokens,
              profile_id_used: profileId,
            })
            .returning();
          cardMessageId = card?.id;
        }

        safeEnqueue(
          controller,
          frame("card", {
            id: cardMessageId,
            role: "assistant",
            content: finalText,
            metadata: serializeJson(cardMeta),
          }),
        );

        await bumpConversationActivity(db, conversationId, "meihua");

        safeEnqueue(controller, frame("done", {}));
      } catch (e) {
        if ((e as Error)?.name === "AbortError") {
          if (process.env.NODE_ENV !== "production") {
            console.info("/api/divination/meihua client aborted");
          }
        } else {
          if (process.env.NODE_ENV !== "production") {
            console.error("/api/divination/meihua 失败", e);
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
        }
      } finally {
        stopHeartbeat();
        try {
          controller.close();
        } catch {
          /* 已 close 不致命 */
        }
      }
    },
    cancel() {
      ac.abort(new DOMException("Client disconnected", "AbortError"));
    },
  });

  return new Response(sse, { headers: SSE_HEADERS });
}
