import { BOTTOM_NAV_OFFSET_CSS } from "@/lib/layout/bottom-nav";
import { isMobileUa, isWechatUA } from "./ua";

export type ChatInputDockState = {
  layoutShrinkKeyboard: boolean;
  keyboardInset: number;
  keyboardActive: boolean;
};

export type ChatInputDockOptions = {
  /** 默认 true；/chat 隐藏底栏时传 false */
  reserveBottomNav?: boolean;
};

/** /chat 等已隐藏 BottomNav 的页面：仅留 Home 指示条安全区 */
export const CHAT_INPUT_BOTTOM_CSS = "env(safe-area-inset-bottom, 0px)";

function dockOffset(reserveBottomNav: boolean): string {
  return reserveBottomNav ? BOTTOM_NAV_OFFSET_CSS : CHAT_INPUT_BOTTOM_CSS;
}

/**
 * 计算 ChatInput fixed 定位的 bottom 值。
 *
 * 策略（按优先级）：
 * 1. 布局视口已随键盘缩短（resizes-content / 微信 window.resize）→ bottom:0
 * 2. 微信内置浏览器 → 永不叠 visualViewport inset（X5/WK 均会误报）
 * 3. 其他移动端 + 键盘开 + 布局未缩短 → 用 visualViewport inset（旧版浏览器）
 * 4. 默认 → 避让 BottomNav（或 /chat 仅 safe-area）
 */
export function resolveChatInputDockBottom(
  state: ChatInputDockState,
  options?: ChatInputDockOptions,
): string {
  const reserveBottomNav = options?.reserveBottomNav ?? true;
  const idleBottom = dockOffset(reserveBottomNav);

  if (state.layoutShrinkKeyboard) {
    return reserveBottomNav ? "0px" : CHAT_INPUT_BOTTOM_CSS;
  }

  if (isWechatUA()) {
    return idleBottom;
  }

  if (state.keyboardActive && isMobileUa() && state.keyboardInset > 0) {
    return `${state.keyboardInset}px`;
  }

  return idleBottom;
}

/** 消息流内 FormCard / Sheet 聚焦时隐藏底部 ChatInput（勿因键盘误报单独隐藏） */
export function shouldHideChatInputForExternalKeyboard(
  externalEditableFocused: boolean,
): boolean {
  return externalEditableFocused;
}

/** 微信 X5 / iOS WK：visualViewport inset 不可信 */
export function shouldIgnoreVisualViewportKeyboardInset(): boolean {
  return isWechatUA();
}
