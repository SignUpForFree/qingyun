import { describe, it, expect, vi, afterEach } from "vitest";
import {
  isMobileKeyboardOpen,
  isMobileKeyboardActive,
  MOBILE_KEYBOARD_INSET_THRESHOLD,
} from "./use-visual-viewport-inset";
import { shouldIgnoreVisualViewportKeyboardInset } from "./chat-input-dock";

describe("isMobileKeyboardOpen", () => {
  it("阈值以下不算键盘", () => {
    expect(isMobileKeyboardOpen(20)).toBe(false);
    expect(isMobileKeyboardOpen(MOBILE_KEYBOARD_INSET_THRESHOLD + 1)).toBe(true);
  });
});

describe("isMobileKeyboardActive", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("微信（Android/iOS）忽略 visualViewport inset", () => {
    for (const ua of [
      "Mozilla/5.0 (Linux; Android 12) MicroMessenger/8.0.40 Mobile",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger/8.0.40 Mobile",
    ]) {
      vi.stubGlobal("navigator", { userAgent: ua } as Navigator);
      expect(isMobileKeyboardActive(400, false)).toBe(false);
      expect(isMobileKeyboardActive(400, true)).toBe(true);
      vi.unstubAllGlobals();
    }
  });

  it("系统浏览器：inset 或 layout shrink 均算键盘开", () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/118.0 Mobile",
    } as Navigator);
    expect(isMobileKeyboardActive(400, false)).toBe(true);
    expect(isMobileKeyboardActive(0, true)).toBe(true);
    expect(isMobileKeyboardActive(20, false)).toBe(false);
  });
});

describe("shouldIgnoreVisualViewportKeyboardInset", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("仅微信返回 true", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 12) MicroMessenger/8.0.40 Mobile",
    } as Navigator);
    expect(shouldIgnoreVisualViewportKeyboardInset()).toBe(true);

    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/118.0 Mobile",
    } as Navigator);
    expect(shouldIgnoreVisualViewportKeyboardInset()).toBe(false);
  });
});
