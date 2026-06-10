"use client";

import * as React from "react";
import { isMobileUa, isWechatUA } from "./ua";
import { shouldIgnoreVisualViewportKeyboardInset } from "./chat-input-dock";
import {
  computeViewportKeyboardInset,
  isMobileKeyboardOpen,
  nextBaselineInnerHeight,
} from "./mobile-keyboard";

export { isMobileKeyboardOpen, MOBILE_KEYBOARD_INSET_THRESHOLD } from "./mobile-keyboard";

/**
 * 估算软键盘占用高度。
 *
 * - iOS：visualViewport 收缩
 * - Android / 微信内置浏览器：常只缩 window.innerHeight，visualViewport 不变
 * - 微信内置浏览器：visualViewport 误报，inset 恒为 0（靠 layout shrink 检测）
 */
export function useVisualViewportInset(): number {
  const [inset, setInset] = React.useState(0);
  const baselineRef = React.useRef(0);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const update = () => {
      if (shouldIgnoreVisualViewportKeyboardInset()) {
        setInset(0);
        return;
      }

      const vv = window.visualViewport;
      const innerHeight = window.innerHeight;
      if (baselineRef.current === 0) baselineRef.current = innerHeight;

      const nextInset = computeViewportKeyboardInset({
        innerHeight,
        visualViewportHeight: vv?.height ?? null,
        visualViewportOffsetTop: vv?.offsetTop ?? null,
        baselineInnerHeight: baselineRef.current,
      });

      baselineRef.current = nextBaselineInnerHeight(
        baselineRef.current,
        innerHeight,
        nextInset,
      );
      setInset(nextInset);
    };

    const resetBaseline = () => {
      baselineRef.current = window.innerHeight;
      update();
    };

    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    window.addEventListener("orientationchange", resetBaseline);

    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
      window.removeEventListener("orientationchange", resetBaseline);
    };
  }, []);

  return inset;
}

/** 检测 layout innerHeight 是否随软键盘缩小（resizes-content / 微信 resize） */
export function useLayoutShrinkKeyboardOpen(): boolean {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!isMobileUa()) return;

    let baseline = window.innerHeight;

    const update = () => {
      const h = window.innerHeight;
      if (h > baseline) baseline = h;
      setOpen(baseline - h > 60);
    };

    const resetBaseline = () => {
      baseline = window.innerHeight;
      update();
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", resetBaseline);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", resetBaseline);
    };
  }, []);

  return open;
}

export function isMobileKeyboardActive(
  inset: number,
  layoutShrinkKeyboard: boolean,
): boolean {
  if (isWechatUA()) {
    return layoutShrinkKeyboard;
  }
  return isMobileKeyboardOpen(inset) || layoutShrinkKeyboard;
}
