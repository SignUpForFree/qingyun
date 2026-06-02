import { describe, it, expect } from "vitest";
import { BAZI_SLOT_DELIMITERS } from "@/lib/ai/prompts/bazi-report-template";
import { createEmptyBaziReportSlots } from "./bazi-report-slots";
import {
  getBaziReportVisibleBlockIndex,
  isBaziReportSectionVisible,
} from "./bazi-report-reveal";

describe("bazi-report-reveal", () => {
  it("流式未开始时仅展示总标题块", () => {
    const slots = createEmptyBaziReportSlots();
    expect(getBaziReportVisibleBlockIndex("", slots, true)).toBe(0);
    expect(isBaziReportSectionVisible("h_part5", 0)).toBe(false);
  });

  it("流式仅有 part1 分界时不露出后续章节标题", () => {
    const raw = `${BAZI_SLOT_DELIMITERS.part1}\n用户名：11`;
    const slots = createEmptyBaziReportSlots();
    slots.part1 = "用户名：11";
    const idx = getBaziReportVisibleBlockIndex(raw, slots, true);
    expect(idx).toBe(1);
    expect(isBaziReportSectionVisible("h_part5", idx)).toBe(false);
    expect(isBaziReportSectionVisible("h_part1", idx)).toBe(true);
  });

  it("非流式展示至最后一个有正文的槽位", () => {
    const slots = createEmptyBaziReportSlots();
    slots.part1 = "A";
    slots.part3 = "C";
    expect(getBaziReportVisibleBlockIndex("", slots, false)).toBe(3);
    expect(isBaziReportSectionVisible("h_part4", 3)).toBe(false);
    expect(isBaziReportSectionVisible("h_part3", 3)).toBe(true);
  });
});
