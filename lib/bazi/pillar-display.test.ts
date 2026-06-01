import { describe, it, expect } from "vitest";
import { BAZI_PILLAR_DISPLAY_ORDER, WUXING_DISPLAY_ORDER } from "./pillar-display";

describe("pillar-display", () => {
  it("横排命盘为时日月年（左→右）", () => {
    expect(BAZI_PILLAR_DISPLAY_ORDER).toEqual(["hour", "day", "month", "year"]);
  });

  it("五行为相生序木火土金水", () => {
    expect(WUXING_DISPLAY_ORDER).toEqual(["木", "火", "土", "金", "水"]);
  });
});
