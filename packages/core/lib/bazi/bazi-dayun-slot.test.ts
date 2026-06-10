import { describe, it, expect } from "vitest";
import {
  mergeDayunTableRows,
  parseDayunInterpretationsFromSlot,
  selectDayunRowsForDisplay,
} from "./bazi-dayun-slot";

const dayun = [
  { pillar: "乙未", startAge: 22, endAge: 31, fortune: "大吉" as const },
  { pillar: "丙申", startAge: 32, endAge: 41, fortune: "平" as const },
  { pillar: "丁酉", startAge: 42, endAge: 51, fortune: "吉" as const },
];

describe("bazi-dayun-slot", () => {
  it("解析表格运程解读列", () => {
    const slot = [
      "| 大运 | 年龄 | 运势等级 | 运程解读 |",
      "|---|---|---|---|",
      "| 乙未 | 22-31岁 | 大吉 | 当前事业顺利拓展 |",
      "| 丙申 | 32-41岁 | 平 | |",
    ].join("\n");
    const { byPillar } = parseDayunInterpretationsFromSlot(slot);
    expect(byPillar["乙未"]).toContain("事业顺利");
    expect(byPillar["丙申"]).toBeUndefined();
  });

  it("空解读列用引擎兜底，流式用占位", () => {
    const slot = [
      "| 大运 | 年龄 | 运势等级 | 运程解读 |",
      "|---|---|---|---|",
      "| 乙未 | 22-31 | 大吉 | 很详细的大运分析内容超过三十字应该成立 |",
      "| 丙申 | 32-41 | 平 | |",
    ].join("\n");

    const done = mergeDayunTableRows(dayun, "乙未", slot, { streaming: false });
    expect(done.rows[0]!.interpretation).toContain("大运分析");
    expect(done.rows[1]!.interpretation.length).toBeGreaterThan(10);
    expect(done.rows[1]!.interpretation).not.toBe("");

    const live = mergeDayunTableRows(dayun, "乙未", slot, { streaming: true });
    expect(live.rows[1]!.interpretation).toBe("解读生成中…");
  });

  it("从当前大运起展示连续三步", () => {
    expect(selectDayunRowsForDisplay(dayun, "乙未").map((d) => d.pillar)).toEqual([
      "乙未",
      "丙申",
      "丁酉",
    ]);
  });
});
