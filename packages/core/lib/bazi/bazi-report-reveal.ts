import {
  BAZI_REPORT_SLOT_IDS,
  BAZI_SLOT_DELIMITERS,
  type BaziReportSlotId,
} from "@/lib/ai/prompts/bazi-report-template";
import type { BaziReportSlots } from "@/lib/bazi/bazi-report-slots";

/** 模板 section.id → 展示块序号（0=报告总标题，1=第一部分…） */
export const BAZI_SECTION_BLOCK_INDEX: Record<string, number> = {
  doc_title: 0,
  h_part1: 1,
  s_part1: 1,
  h_part2: 2,
  chart: 2,
  s_part2: 2,
  h_part3: 3,
  s_part3: 3,
  h_part4: 4,
  s_part4: 4,
  h_part5: 5,
  s_part5: 5,
  h_part6: 6,
  s_part6: 6,
  h_part7: 7,
  s_part7: 7,
  h_part8: 8,
  s_part8: 8,
  h_part9: 9,
  s_part9: 9,
  h_part10: 10,
  s_part10: 10,
};

export const BAZI_REPORT_MAX_BLOCK_INDEX = 10;

function highestDelimiterSlotIndex(raw: string): number {
  let highest = -1;
  for (let i = 0; i < BAZI_REPORT_SLOT_IDS.length; i++) {
    const id = BAZI_REPORT_SLOT_IDS[i] as BaziReportSlotId;
    if (raw.includes(BAZI_SLOT_DELIMITERS[id])) highest = i;
  }
  return highest;
}

/**
 * 流式时仅展示已开始的块，避免一次性露出全部章节标题。
 * 非流式：展示到最后一个有正文的槽位对应块。
 */
export function getBaziReportVisibleBlockIndex(
  raw: string,
  slots: BaziReportSlots,
  streaming: boolean,
): number {
  if (streaming) {
    const delimIdx = highestDelimiterSlotIndex(raw);
    if (delimIdx < 0) {
      return slots.part1.trim() ? 1 : 0;
    }
    return delimIdx + 1;
  }

  let lastWithBody = 0;
  for (let i = 0; i < BAZI_REPORT_SLOT_IDS.length; i++) {
    const id = BAZI_REPORT_SLOT_IDS[i] as BaziReportSlotId;
    if (slots[id]?.trim()) lastWithBody = i + 1;
  }
  return lastWithBody;
}

export function isBaziReportSectionVisible(
  sectionId: string,
  visibleBlockIndex: number,
): boolean {
  const block = BAZI_SECTION_BLOCK_INDEX[sectionId];
  if (block === undefined) return false;
  return block <= visibleBlockIndex;
}
