"use client";

import * as React from "react";
import { useVisualViewportInset } from "./use-visual-viewport-inset";

const KeyboardInsetContext = React.createContext(0);

/** AppShell 层单例监听 visualViewport，避免 BottomNav / ChatInput 重复订阅 */
export function KeyboardInsetProvider({ children }: { children: React.ReactNode }) {
  const inset = useVisualViewportInset();
  return (
    <KeyboardInsetContext.Provider value={inset}>{children}</KeyboardInsetContext.Provider>
  );
}

export function useKeyboardInset(): number {
  return React.useContext(KeyboardInsetContext);
}
