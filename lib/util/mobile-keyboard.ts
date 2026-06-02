/** 小于此值视为 iOS 地址栏/toolbar 变化，不算软键盘 */
export const MOBILE_KEYBOARD_INSET_THRESHOLD = 60;

export function isMobileKeyboardOpen(inset: number): boolean {
  return inset > MOBILE_KEYBOARD_INSET_THRESHOLD;
}

/** 是否属于会唤起输入法的可编辑控件 */
export function isEditableElement(el: EventTarget | null | undefined): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return !["button", "submit", "reset", "checkbox", "radio", "file", "hidden", "image"].includes(
      type,
    );
  }
  return false;
}

export interface ViewportKeyboardMetrics {
  innerHeight: number;
  visualViewportHeight: number | null;
  visualViewportOffsetTop: number | null;
  baselineInnerHeight: number;
}

/** 根据 visualViewport 与 innerHeight 相对基线收缩估算键盘高度 */
export function computeViewportKeyboardInset(metrics: ViewportKeyboardMetrics): number {
  const { innerHeight, baselineInnerHeight } = metrics;

  let inset = 0;
  if (metrics.visualViewportHeight != null) {
    const offsetTop = metrics.visualViewportOffsetTop ?? 0;
    inset = Math.max(0, innerHeight - metrics.visualViewportHeight - offsetTop);
  }

  if (!isMobileKeyboardOpen(inset)) {
    const shrink = Math.max(0, baselineInnerHeight - innerHeight);
    if (isMobileKeyboardOpen(shrink)) inset = shrink;
  }

  return isMobileKeyboardOpen(inset) ? inset : 0;
}

/** 键盘关闭时刷新 innerHeight 基线（Android 常用） */
export function nextBaselineInnerHeight(
  currentBaseline: number,
  innerHeight: number,
  keyboardInset: number,
): number {
  if (isMobileKeyboardOpen(keyboardInset)) return currentBaseline;
  return Math.max(currentBaseline, innerHeight);
}
