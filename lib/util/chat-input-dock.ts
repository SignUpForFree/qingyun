import { BOTTOM_NAV_OFFSET_CSS } from "@/lib/layout/bottom-nav";
import { isMobileUa, isWechatUA } from "./ua";

export type ChatInputDockState = {
  layoutShrinkKeyboard: boolean;
  keyboardInset: number;
  keyboardActive: boolean;
};

/**
 * 计算 ChatInput fixed 定位的 bottom 值。
 *
 * 策略（按优先级）：
 * 1. 布局视口已随键盘缩短（resizes-content / 微信 window.resize）→ bottom:0
 * 2. 微信内置浏览器 → 永不叠 visualViewport inset（X5/WK 均会误报）
 * 3. 其他移动端 + 键盘开 + 布局未缩短 → 用 visualViewport inset（旧版浏览器）
 * 4. 默认 → 避让 BottomNav
 */
export function resolveChatInputDockBottom(state: ChatInputDockState): string {
  if (state.layoutShrinkKeyboard) {
    return "0px";
  }

  if (isWechatUA()) {
    return BOTTOM_NAV_OFFSET_CSS;
  }

  if (state.keyboardActive && isMobileUa() && state.keyboardInset > 0) {
    return `${state.keyboardInset}px`;
  }

  return BOTTOM_NAV_OFFSET_CSS;
}

/** 消息流内 FormCard / Sheet 唤起键盘时，隐藏底部 ChatInput */
export function shouldHideChatInputForExternalKeyboard(
  keyboardActive: boolean,
  barFocused: boolean,
): boolean {
  return keyboardActive && !barFocused;
}

/** 微信 X5 / iOS WK：visualViewport inset 不可信 */
export function shouldIgnoreVisualViewportKeyboardInset(): boolean {
  return isWechatUA();
}
