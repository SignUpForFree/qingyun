import { describe, it, expect, vi, afterEach } from "vitest";
import {
  resolveChatInputDockBottom,
  shouldHideChatInputForExternalKeyboard,
  shouldIgnoreVisualViewportKeyboardInset,
} from "./chat-input-dock";
import { BOTTOM_NAV_OFFSET_CSS } from "@/lib/layout/bottom-nav";

const NAV = BOTTOM_NAV_OFFSET_CSS;

function stubUa(ua: string) {
  vi.stubGlobal("navigator", { userAgent: ua } as Navigator);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveChatInputDockBottom — 环境矩阵", () => {
  it("任意环境：layout shrink → bottom:0", () => {
    stubUa("Mozilla/5.0 (Linux; Android 12) Chrome/118 Mobile");
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: true,
        keyboardInset: 400,
        keyboardActive: true,
      }),
    ).toBe("0px");
  });

  it("安卓微信：误报 inset 时仍避让底栏，不顶飞", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 MicroMessenger/8.0.40 Mobile",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 0,
        keyboardActive: false,
      }),
    ).toBe(NAV);
  });

  it("安卓微信：键盘弹起 layout shrink → bottom:0", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 MicroMessenger/8.0.40 Mobile",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: true,
        keyboardInset: 0,
        keyboardActive: true,
      }),
    ).toBe("0px");
  });

  it("iOS 微信：同安卓微信，不用 visualViewport inset", () => {
    stubUa(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger/8.0.40 Mobile",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 0,
        keyboardActive: false,
      }),
    ).toBe(NAV);
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: true,
        keyboardInset: 0,
        keyboardActive: true,
      }),
    ).toBe("0px");
  });

  it("iOS Safari（resizes-content）：layout shrink → bottom:0", () => {
    stubUa(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: true,
        keyboardInset: 0,
        keyboardActive: true,
      }),
    ).toBe("0px");
  });

  it("iOS Safari 旧版（无 layout shrink）：用 visualViewport inset", () => {
    stubUa(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 320,
        keyboardActive: true,
      }),
    ).toBe("320px");
  });

  it("Android Chrome：layout shrink → bottom:0", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/118.0 Mobile Safari/537.36",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: true,
        keyboardInset: 0,
        keyboardActive: true,
      }),
    ).toBe("0px");
  });

  it("Android Chrome 旧 WebView：无 shrink 时用 inset", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/118.0 Mobile Safari/537.36",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 280,
        keyboardActive: true,
      }),
    ).toBe("280px");
  });

  it("桌面端：始终避让底栏", () => {
    stubUa("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/118.0");
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 0,
        keyboardActive: false,
      }),
    ).toBe(NAV);
  });

  it("聚焦但未检测到键盘：避让底栏（不提前贴底盖住导航）", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 MicroMessenger/8.0.40 Mobile",
    );
    expect(
      resolveChatInputDockBottom({
        layoutShrinkKeyboard: false,
        keyboardInset: 0,
        keyboardActive: false,
      }),
    ).toBe(NAV);
  });
});

describe("shouldHideChatInputForExternalKeyboard", () => {
  it("消息流内表单唤起键盘 → 隐藏底部输入栏", () => {
    expect(shouldHideChatInputForExternalKeyboard(true, false)).toBe(true);
  });

  it("用户点底部输入栏 → 不隐藏", () => {
    expect(shouldHideChatInputForExternalKeyboard(true, true)).toBe(false);
  });

  it("键盘未开 → 不隐藏", () => {
    expect(shouldHideChatInputForExternalKeyboard(false, false)).toBe(false);
  });
});

describe("shouldIgnoreVisualViewportKeyboardInset", () => {
  it("微信内置（iOS / Android）→ 忽略", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 MicroMessenger/8.0.40 Mobile",
    );
    expect(shouldIgnoreVisualViewportKeyboardInset()).toBe(true);

    stubUa(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger/8.0.40 Mobile",
    );
    expect(shouldIgnoreVisualViewportKeyboardInset()).toBe(true);
  });

  it("系统浏览器 → 不忽略", () => {
    stubUa(
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/118.0 Mobile Safari/537.36",
    );
    expect(shouldIgnoreVisualViewportKeyboardInset()).toBe(false);
  });
});
