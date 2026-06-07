"use client";

import * as React from "react";
import { INTENT_AUTO_TEXT, type ModuleIntent } from "@/lib/chat/module-intent";

/** StrictMode 双 mount 时 ref 会重置；用模块级锁避免同一条 auto-send 连发两次 */
const mountAutoSendDone = new Set<string>();

interface UseMountActionsOptions {
  send: (text: string) => Promise<void>;
  /** /chat?initial= 显式首条 */
  autoSendText?: string;
  /**
   * 首页 ?intent=：先展示续上的历史，再在同一会话里 auto-send 开场话术触发功能。
   */
  openingIntent?: ModuleIntent | null;
}

/**
 * mount 时的一次性副作用：
 * - autoSendText（?initial=）优先
 * - openingIntent（?intent=）→ 在已续上的会话里发送「我要抽灵签」等开场
 */
export function useMountActions({
  send,
  autoSendText,
  openingIntent,
}: UseMountActionsOptions): void {
  const sentRef = React.useRef(false);
  const sendRef = React.useRef(send);
  React.useEffect(() => {
    sendRef.current = send;
  }, [send]);

  React.useEffect(() => {
    if (sentRef.current) return;
    const autoText =
      autoSendText
      ?? (openingIntent ? INTENT_AUTO_TEXT[openingIntent] : undefined);
    if (!autoText) return;

    const lockKey = autoSendText
      ? `initial:${autoSendText}`
      : `opening:${openingIntent}`;
    if (mountAutoSendDone.has(lockKey)) {
      sentRef.current = true;
      return;
    }
    mountAutoSendDone.add(lockKey);
    sentRef.current = true;
    void sendRef.current(autoText);
  }, [autoSendText, openingIntent]);
}
