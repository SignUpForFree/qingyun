import { describe, it, expect } from "vitest";
import {
  BAZI_SLOT_DELIMITERS,
} from "@/lib/ai/prompts/bazi-report-template";
import {
  createEmptyBaziReportSlots,
  isLegacyBaziMarkdownReport,
  isStructuredBaziReport,
  joinBaziReportSlotsForCopy,
  parseBaziReportSlots,
  resolveBaziReportSlots,
} from "./bazi-report-slots";

describe("bazi-report-slots", () => {
  it("按分界符提取槽位，与出现顺序无关", () => {
    const raw = [
      BAZI_SLOT_DELIMITERS.part4,
      "婚姻感情内容",
      BAZI_SLOT_DELIMITERS.part2_wuxing,
      "五行齐全",
      BAZI_SLOT_DELIMITERS.part1,
      "用户名：测试",
    ].join("\n");

    const slots = parseBaziReportSlots(raw);
    expect(slots.part1).toContain("用户名");
    expect(slots.part2_wuxing).toContain("五行齐全");
    expect(slots.part4).toContain("婚姻感情");
  });

  it("createEmptyBaziReportSlots 每次返回新对象", () => {
    const a = createEmptyBaziReportSlots();
    const b = createEmptyBaziReportSlots();
    a.part1 = "x";
    expect(b.part1).toBe("");
    expect(a).not.toBe(b);
  });

  it("isStructuredBaziReport 识别槽位格式", () => {
    expect(isStructuredBaziReport("===BAZI_SLOT_PART1===\nhi")).toBe(true);
    expect(isStructuredBaziReport("## 第二部分")).toBe(false);
  });

  it("空流式默认走冻结模板解析（无分界时暂存 part1）", () => {
    expect(resolveBaziReportSlots("").part1).toBe("");
    expect(resolveBaziReportSlots("流式前缀").part1).toBe("流式前缀");
  });

  it("isLegacyBaziMarkdownReport 识别旧 ## 章节格式", () => {
    expect(isLegacyBaziMarkdownReport("## 第二部分\n内容")).toBe(true);
    expect(isLegacyBaziMarkdownReport("===BAZI_SLOT_PART1===\nhi")).toBe(false);
    expect(isLegacyBaziMarkdownReport("")).toBe(false);
  });

  it("sanitize 去掉重复章节标题与玄学敏感词", () => {
    const raw = [
      BAZI_SLOT_DELIMITERS.part8,
      "### 玄学开运干货",
      "开运干货清单",
      "- 幸运颜色：红",
      BAZI_SLOT_DELIMITERS.part9,
      "贵人与小人",
      "命中贵人：同事",
    ].join("\n");
    const slots = parseBaziReportSlots(raw);
    expect(slots.part8).not.toContain("玄学");
    expect(slots.part8).not.toMatch(/开运干货清单/);
    expect(slots.part8).toContain("幸运颜色");
    expect(slots.part9).not.toMatch(/^贵人与小人/m);
    expect(slots.part9).toContain("命中贵人");
  });

  it("joinBaziReportSlotsForCopy 拼接非空槽", () => {
    const slots = createEmptyBaziReportSlots();
    slots.part1 = "A";
    slots.part3 = "B";
    expect(joinBaziReportSlotsForCopy(slots)).toBe("A\n\nB");
  });
});
