import { describe, it, expect } from "vitest";
import {
  computeViewportKeyboardInset,
  isEditableElement,
  nextBaselineInnerHeight,
} from "./mobile-keyboard";

describe("isEditableElement", () => {
  it("textarea / text input 为可编辑", () => {
    expect(isEditableElement(document.createElement("textarea"))).toBe(true);
    const input = document.createElement("input");
    input.type = "text";
    expect(isEditableElement(input)).toBe(true);
  });

  it("button / checkbox 不算可编辑", () => {
    const btn = document.createElement("input");
    btn.type = "button";
    expect(isEditableElement(btn)).toBe(false);
    expect(isEditableElement(document.createElement("button"))).toBe(false);
  });
});

describe("computeViewportKeyboardInset", () => {
  it("visualViewport 收缩 → 返回键盘高度", () => {
    expect(
      computeViewportKeyboardInset({
        innerHeight: 800,
        visualViewportHeight: 500,
        visualViewportOffsetTop: 0,
        baselineInnerHeight: 800,
      }),
    ).toBe(300);
  });

  it("visualViewport 无变化时 innerHeight 相对基线收缩（Android）", () => {
    expect(
      computeViewportKeyboardInset({
        innerHeight: 450,
        visualViewportHeight: 450,
        visualViewportOffsetTop: 0,
        baselineInnerHeight: 800,
      }),
    ).toBe(350);
  });

  it("无显著收缩 → 0", () => {
    expect(
      computeViewportKeyboardInset({
        innerHeight: 800,
        visualViewportHeight: 780,
        visualViewportOffsetTop: 0,
        baselineInnerHeight: 800,
      }),
    ).toBe(0);
  });
});

describe("nextBaselineInnerHeight", () => {
  it("键盘关闭时基线上调", () => {
    expect(nextBaselineInnerHeight(750, 800, 0)).toBe(800);
  });

  it("键盘打开时不改基线", () => {
    expect(nextBaselineInnerHeight(800, 450, 350)).toBe(800);
  });
});
