import "server-only";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { messages, slips } from "@/lib/db/schema";
import { buildSlipImageUrl } from "@/lib/divination/slip-image-url";
import { pickSlip } from "@/lib/divination/slips";
import { serializeJson } from "@/lib/db/json";
import {
  bumpConversationActivity,
  enforceRateLimit,
  guardHardBlock,
  jsonError,
  parseJsonBody,
  requireConversationOwned,
} from "@/lib/chat/route-helpers";

/**
 * /api/divination/qianwen — 抽签 step1 & step2 (M2.16, spec §4.4)
 *
 * 核心逻辑（供 Next 与独立后端共用）。userId 由各框架解析后传入。
 *
 * 两阶段流程（同一端点，body 字段决定走哪步）：
 *   Step 1: { conversationId, category } → 写 slip_question_input 卡
 *   Step 2: { conversationId, category, userQuestion } → drawSlip → 写 slip_image 卡
 */

const VALID_CATEGORIES = [
  "综合运势",
  "事业学业",
  "财运",
  "感情姻缘",
  "人际贵人",
  "平安健康",
] as const;

const bodySchema = z.object({
  conversationId: z.string().min(1).nullish(),
  category: z.enum(VALID_CATEGORIES),
  userQuestion: z.string().trim().min(1).max(500).optional(),
});

export async function handleQianwenTurn(req: Request, userId: string): Promise<Response> {
  const body = await parseJsonBody(req, bodySchema);
  if (body.error) return body.error;
  const { conversationId, category, userQuestion } = body.data;

  const safetyFail = guardHardBlock({ text: userQuestion ?? "" });
  if (userQuestion && safetyFail) return safetyFail;

  const limited = await enforceRateLimit(userId, "divination", "抽签");
  if (limited) return limited;

  if (!conversationId) return jsonError("conversationId 必填", 400);
  const db = getDb();
  const ownedFail = await requireConversationOwned(db, conversationId, userId);
  if (ownedFail) return ownedFail;

  // ============ Step 1：仅 category，写 slip_question_input 卡 ============
  if (!userQuestion) {
    const cardMeta = {
      ui: "slip_question_input" as const,
      category,
      placeholder: `默念${category}相关的具体问题，写下来更准`,
    };
    const [card] = await db
      .insert(messages)
      .values({
        conversation_id: conversationId,
        role: "assistant",
        content: `请默念${category}的具体问题`,
        intent: "divination",
        metadata: serializeJson(cardMeta),
      })
      .returning();

    return Response.json({
      step: "question_input",
      card: {
        id: card?.id,
        role: "assistant",
        content: `请默念${category}的具体问题`,
        metadata: serializeJson(cardMeta),
      },
    });
  }

  // ============ Step 2：完整 input，抽签 + 写 slip_image 卡 ============
  await db.insert(messages).values({
    conversation_id: conversationId,
    role: "user",
    content: userQuestion,
    intent: "divination",
  });

  const today = new Date().toISOString().slice(0, 10);
  const seed = `${userId}:${today}:${category}:${userQuestion}`;
  const pick = pickSlip({ seed, max: 100 });

  const [slip] = await db.select().from(slips).where(eq(slips.number, pick.number)).limit(1);

  if (!slip) {
    return jsonError(`第 ${pick.number} 签数据未就绪（M3 seed 后可用）`, 503);
  }

  let reading = slip.default_reading;
  let allReadings: Record<string, string> = {};
  try {
    allReadings = JSON.parse(slip.category_readings) as Record<string, string>;
    reading = allReadings[category] ?? slip.default_reading;
  } catch {
    /* JSON 坏的话 fallback default_reading；allReadings 保持空对象 */
  }

  const SLIP_DIM_MAP: Record<string, string> = {
    综合运势: "综合",
    事业学业: "事业",
    财运: "财运",
    感情姻缘: "感情",
    人际贵人: "人际",
    平安健康: "健康",
  };
  const readings: Record<string, string> = {};
  for (const [k, v] of Object.entries(allReadings)) {
    const short = SLIP_DIM_MAP[k] ?? k;
    if (typeof v === "string" && v.trim()) readings[short] = v;
  }

  const poemLines = slip.poem
    .split(/[\n，。！？]+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 4);

  const cardMeta = {
    ui: "slip_image" as const,
    slipNumber: slip.number,
    level: slip.level,
    title: slip.title,
    poemLines,
    imageUrl: buildSlipImageUrl(slip.number, category),
    category,
    reading,
    readings,
  };

  const [card] = await db
    .insert(messages)
    .values({
      conversation_id: conversationId,
      role: "assistant",
      content: `第 ${slip.number} 签 · ${slip.title}`,
      intent: "divination",
      metadata: serializeJson(cardMeta),
    })
    .returning();

  await bumpConversationActivity(db, conversationId, "divination");

  return Response.json({
    step: "slip_drawn",
    card: {
      id: card?.id,
      role: "assistant",
      content: `第 ${slip.number} 签 · ${slip.title}`,
      metadata: serializeJson(cardMeta),
    },
  });
}
