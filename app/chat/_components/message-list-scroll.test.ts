import { describe, expect, it } from "vitest";
import {
  isAtStreamFollowBottom,
  nextStreamFollowState,
  STREAM_FOLLOW_REATTACH_PX,
} from "./message-list-scroll";

describe("message-list-scroll", () => {
  function mockRoot(scrollTop: number, scrollHeight = 2000, clientHeight = 400) {
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
    el.scrollTop = scrollTop;
    return el;
  }

  it("距底部 96px 内不再算跟随（仅 ≤ REATTACH 才算）", () => {
    const root = mockRoot(2000 - 400 - 50);
    expect(isAtStreamFollowBottom(root)).toBe(false);
    expect(STREAM_FOLLOW_REATTACH_PX).toBeLessThan(50);
  });

  it("scrollTop 减小即脱离跟随", () => {
    const root = mockRoot(1500);
    const next = nextStreamFollowState(root, 1600, true);
    expect(next.follow).toBe(false);
  });

  it("滚回最底才恢复跟随", () => {
    const bottom = 2000 - 400;
    const root = mockRoot(bottom);
    const next = nextStreamFollowState(root, bottom - 10, false);
    expect(next.follow).toBe(true);
  });
});
