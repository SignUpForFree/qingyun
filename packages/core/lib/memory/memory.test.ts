import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { getDb } from "@/lib/db/client";
import {
  users,
  conversations,
  messages,
  memoryPersona,
  memoryEvents,
  memoryStates,
  memoryExtractions,
} from "@/lib/db/schema";
import { eq } from "drizzle-orm";

import { classifyRecallScope } from "./retrieve/classify";
import { parseExtraction } from "./extract/schema";
import { mergePersona, getPersona, personaToText } from "./repo/persona";
import { appendEvent, listEvents } from "./repo/events";
import { dispatchExtraction } from "./extract/dispatch";
import { retrieveMemory, buildMemoryPromptBlock } from "./retrieve/service";
import { resetVectorStore } from "./vector/store";
import { resetEmbeddingProvider } from "./embedding/provider";
import { shouldExtract } from "./extract/trigger";

/**
 * 四层记忆模块单测：classify / 萃取 JSON 解析 / 三层分流落库 / RAG 检索 / 事件时序。
 * 用 mock embedding（确定性）+ 内存向量库 + 共享 dev.test.db。
 */

const USER = "u-mem-test-1";
const NOW = new Date().toISOString();

beforeEach(async () => {
  process.env.MEMORY_ENABLED = "1";
  delete process.env.EMBEDDING_KIND; // → mock
  delete process.env.MILVUS_ADDRESS; // → 内存向量库
  resetVectorStore();
  resetEmbeddingProvider();

  const db = getDb();
  await db.delete(memoryExtractions);
  await db.delete(memoryStates);
  await db.delete(memoryEvents);
  await db.delete(memoryPersona);
  await db.delete(messages);
  await db.delete(conversations);
  await db.delete(users);
  await db.insert(users).values({ id: USER, created_at: NOW, updated_at: NOW });
});

afterEach(() => {
  delete process.env.MEMORY_ENABLED;
});

describe("classifyRecallScope", () => {
  it("命中过往关键词 → past", () => {
    expect(classifyRecallScope("我之前那段感情是怎么回事")).toBe("past");
    expect(classifyRecallScope("我前任对我影响很大")).toBe("past");
  });
  it("命中当前关键词 → current", () => {
    expect(classifyRecallScope("我现在的事业运势如何")).toBe("current");
    expect(classifyRecallScope("最近老是失眠")).toBe("current");
  });
  it("无明显时间指向 → generic", () => {
    expect(classifyRecallScope("帮我看看感情")).toBe("generic");
  });
  it("同时含过往与当前 → generic", () => {
    expect(classifyRecallScope("我现在和之前比有什么变化")).toBe("generic");
  });
});

describe("parseExtraction", () => {
  it("解析带 ```json fence 的输出", () => {
    const raw = "好的\n```json\n{\"personaDelta\":{\"性格\":[\"敏感\"]},\"events\":[],\"states\":[]}\n```";
    const r = parseExtraction(raw);
    expect(r.personaDelta).toEqual({ 性格: ["敏感"] });
  });
  it("解析裸 JSON", () => {
    const raw = '{"personaDelta":{},"events":[{"eventType":"感情","title":"分手","summary":"和女友分手"}],"states":[]}';
    const r = parseExtraction(raw);
    expect(r.events).toHaveLength(1);
    expect(r.events[0].statusTag).toBe("ongoing"); // default
    expect(r.events[0].isCurrent).toBe(true); // default
  });
  it("非 JSON / 解析失败 → 空结果", () => {
    expect(parseExtraction("我不知道该说什么")).toEqual({
      personaDelta: {},
      events: [],
      states: [],
    });
  });
});

describe("mergePersona", () => {
  it("增量 merge 去重、不覆盖", async () => {
    await mergePersona(USER, { 性格底色: ["敏感", "重感情"] });
    await mergePersona(USER, { 性格底色: ["敏感", "纠结"], 决策习惯: ["犹豫型"] });
    const traits = await getPersona(USER);
    expect(new Set(traits["性格底色"])).toEqual(new Set(["敏感", "重感情", "纠结"]));
    expect(traits["决策习惯"]).toEqual(["犹豫型"]);

    const text = personaToText(traits);
    expect(text).toContain("性格底色");
    expect(text).toContain("决策习惯");
  });
});

describe("appendEvent 时序堆叠（规则7）", () => {
  it("新当前事件把同类旧当前事件降级为历史，不删除", async () => {
    await appendEvent(USER, {
      eventType: "感情",
      title: "第一段恋爱",
      summary: "和 A 在一起又分手",
      statusTag: "ended",
      isCurrent: true,
    });
    await appendEvent(USER, {
      eventType: "感情",
      title: "新恋爱",
      summary: "和 B 在一起",
      statusTag: "ongoing",
      isCurrent: true,
    });
    const evs = await listEvents(USER);
    expect(evs).toHaveLength(2); // 两条都在，不覆盖
    const current = evs.filter((e) => e.is_current);
    expect(current).toHaveLength(1);
    expect(current[0].title).toBe("新恋爱");
  });
});

describe("dispatchExtraction + retrieveMemory 端到端", () => {
  it("三层分流落库后可被向量检索召回", async () => {
    await dispatchExtraction(USER, {
      personaDelta: { 心理底色: ["长期焦虑"] },
      events: [
        {
          eventType: "事业",
          title: "失业",
          summary: "去年被裁员失业",
          statusTag: "ended",
          isCurrent: false,
        },
      ],
      states: [
        {
          dimension: "事业",
          content: "最近在找工作压力很大",
          emotion: "焦虑",
          isCurrent: true,
        },
        {
          dimension: "梦境",
          content: "反复梦到考试迟到",
          isCurrent: true,
        },
      ],
    });

    // 人格落库
    const traits = await getPersona(USER);
    expect(traits["心理底色"]).toContain("长期焦虑");

    // 向量召回（mock embedder：相同/相近文本得分高）
    const mem = await retrieveMemory(USER, "我最近找工作压力很大");
    expect(mem.personaText).toContain("长期焦虑");
    expect(mem.hits.length).toBeGreaterThan(0);

    const block = buildMemoryPromptBlock(mem);
    expect(block).toContain("用户长期人格画像");
    expect(block).toContain("相关的历史记忆");
  });

  it("MEMORY_ENABLED 关闭 → retrieveMemory 返回空", async () => {
    delete process.env.MEMORY_ENABLED;
    const mem = await retrieveMemory(USER, "随便问问");
    expect(mem.hits).toHaveLength(0);
    expect(mem.personaText).toBe("");
    expect(buildMemoryPromptBlock(mem)).toBe("");
  });
});

describe("shouldExtract 触发条件", () => {
  it("占卜类意图一次即触发", () => {
    expect(shouldExtract({ userMsgCount: 1, lastIntent: "bazi" })).toBe(true);
    expect(shouldExtract({ userMsgCount: 1, lastIntent: "dream" })).toBe(true);
  });
  it("纯 chat 需达到最小轮次", () => {
    expect(shouldExtract({ userMsgCount: 2, lastIntent: "chat" })).toBe(false);
    expect(shouldExtract({ userMsgCount: 5, lastIntent: "chat" })).toBe(true);
  });
});

// retrieveMemory 内部状态后置过滤（规则8）：current 只看当前生效
describe("retrieveMemory 状态后置过滤", () => {
  it("查询当前状态时屏蔽历史事件", async () => {
    const db = getDb();
    await dispatchExtraction(USER, {
      personaDelta: {},
      events: [],
      states: [
        { dimension: "感情", content: "曾经被前任伤害很深", isCurrent: false },
        { dimension: "感情", content: "现在感情状态稳定", isCurrent: true },
      ],
    });
    // 标记第一条为历史（dispatch 已按 isCurrent 落库）
    const all = await db.select().from(memoryStates).where(eq(memoryStates.user_id, USER));
    expect(all).toHaveLength(2);

    const mem = await retrieveMemory(USER, "我现在的感情怎么样");
    expect(mem.scope).toBe("current");
    // current 场景：命中应只含当前生效条目
    expect(mem.hits.every((h) => h.is_current)).toBe(true);
  });
});
