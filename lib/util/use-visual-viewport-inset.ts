"use client";

import * as React from "react";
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
 */
export function useVisualViewportInset(): number {
  const [inset, setInset] = React.useState(0);
  const baselineRef = React.useRef(0);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const update = () => {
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

    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    window.addEventListener("orientationchange", update);

    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return inset;
}
