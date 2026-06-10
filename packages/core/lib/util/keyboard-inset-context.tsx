"use client";

import * as React from "react";
import { isEditableElement } from "./mobile-keyboard";
import {
  isMobileKeyboardActive,
  useLayoutShrinkKeyboardOpen,
  useVisualViewportInset,
} from "./use-visual-viewport-inset";

export interface MobileKeyboardContextValue {
  inset: number;
  layoutShrinkKeyboard: boolean;
  keyboardOpen: boolean;
  /** document 级 focusin 追踪到的可编辑控件（Android 键盘检测失败时的兜底） */
  focusedEditable: HTMLElement | null;
}

const MobileKeyboardContext = React.createContext<MobileKeyboardContextValue>({
  inset: 0,
  layoutShrinkKeyboard: false,
  keyboardOpen: false,
  focusedEditable: null,
});

/** AppShell 层单例：visualViewport + innerHeight + layout shrink + 全局 focus 追踪 */
export function KeyboardInsetProvider({ children }: { children: React.ReactNode }) {
  const inset = useVisualViewportInset();
  const layoutShrinkKeyboard = useLayoutShrinkKeyboardOpen();
  const keyboardOpen = isMobileKeyboardActive(inset, layoutShrinkKeyboard);
  const [focusedEditable, setFocusedEditable] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    if (typeof document === "undefined") return;

    const syncFocusedEditable = () => {
      const active = document.activeElement;
      setFocusedEditable(isEditableElement(active) ? active : null);
    };

    const onFocusIn = (e: FocusEvent) => {
      if (isEditableElement(e.target)) {
        setFocusedEditable(e.target);
      }
    };

    const onFocusOut = () => {
      requestAnimationFrame(syncFocusedEditable);
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const value = React.useMemo<MobileKeyboardContextValue>(
    () => ({
      inset,
      layoutShrinkKeyboard,
      keyboardOpen,
      focusedEditable,
    }),
    [focusedEditable, inset, keyboardOpen, layoutShrinkKeyboard],
  );

  return (
    <MobileKeyboardContext.Provider value={value}>{children}</MobileKeyboardContext.Provider>
  );
}

export function useMobileKeyboard(): MobileKeyboardContextValue {
  return React.useContext(MobileKeyboardContext);
}

/** @deprecated 使用 useMobileKeyboard().inset */
export function useKeyboardInset(): number {
  return React.useContext(MobileKeyboardContext).inset;
}

/** @deprecated 使用 useMobileKeyboard */
export function useKeyboardUi(): MobileKeyboardContextValue {
  return React.useContext(MobileKeyboardContext);
}
