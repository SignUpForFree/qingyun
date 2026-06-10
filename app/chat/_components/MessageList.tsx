"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { CHAT_LIST_INLINE_PADDING } from "./cards/TextBubble";
import {
  MessageBubble,
  type DisplayMessage,
  type CardPickCallback,
  type CardSubmitCallback,
  type CardActionCallback,
} from "./MessageBubble";
import { SlipReportCard } from "./cards/SlipReportCard";
import { StreamingReadingCard } from "./cards/StreamingReadingCard";
import type { StreamingSlipReport } from "./streaming-slip-report";
import type { SlipImageLevel } from "./cards/SlipImageFullscreen";
import {
  isAtStreamFollowBottom,
  nextStreamFollowState,
} from "./message-list-scroll";

/** @deprecated 测试兼容；跟随逻辑见 message-list-scroll */
const PIN_THRESHOLD_PX = 96;

interface MessageListProps {
  messages: DisplayMessage[];
  streamingText: string | null;
  streamingSlipReport?: StreamingSlipReport | null;
  streamingMeihuaMessageId?: string | null;
  streamingBaziMessageId?: string | null;
  streamingDreamMessageId?: string | null;
  className?: string;
  empty?: React.ReactNode;
  onCardPick?: CardPickCallback;
  onCardSubmit?: CardSubmitCallback;
  onCardAction?: CardActionCallback;
  busy?: boolean;
  userAvatarUrl?: string | null;
  userNickname?: string;
  /** 用户主动 send（输入框 / 意图 chip）时递增，强制贴底并恢复流式跟随 */
  userSendScrollKey?: number;
}

/** 消息条数 / id 变化（新气泡、新卡片 shell） */
export function buildScrollStructureKey(messages: DisplayMessage[]): string {
  if (messages.length === 0) return "empty";
  return `${messages.length}|${messages.map((m) => `${m.id}:${m.role}`).join("|")}`;
}

/** 尾部正文/元数据变长（流式 token、八字槽位、抽签阶段） */
export function buildStreamContentKey(
  messages: DisplayMessage[],
  streaming: {
    baziId: string | null;
    meihuaId: string | null;
    dreamId: string | null;
    slip: boolean;
    chatText: boolean;
  },
): string {
  const tail = messages.slice(-4);
  const body = tail
    .map((m) => `${m.id}:${(m.content ?? "").length}:${m.metadata ?? ""}`)
    .join("|");
  return `${body}|bz:${streaming.baziId ?? ""}|mh:${streaming.meihuaId ?? ""}|dr:${streaming.dreamId ?? ""}|sl:${streaming.slip ? 1 : 0}|tx:${streaming.chatText ? 1 : 0}`;
}

/** @deprecated 请用 structure + stream 分拆；保留供旧测试 */
export function buildScrollAnchorKey(messages: DisplayMessage[]): string {
  return `${buildScrollStructureKey(messages)}::${buildStreamContentKey(messages, {
    baziId: null,
    meihuaId: null,
    dreamId: null,
    slip: false,
    chatText: false,
  })}`;
}

export function isScrollPinnedToBottom(root: HTMLElement | null): boolean {
  if (!root) return true;
  const dist = root.scrollHeight - root.scrollTop - root.clientHeight;
  return dist <= PIN_THRESHOLD_PX;
}

function isStreamingActive(props: {
  streamingText: string | null;
  streamingSlipReport: StreamingSlipReport | null;
  streamingBaziMessageId: string | null;
  streamingMeihuaMessageId: string | null;
  streamingDreamMessageId: string | null;
}): boolean {
  return (
    props.streamingText !== null ||
    props.streamingSlipReport !== null ||
    props.streamingBaziMessageId !== null ||
    props.streamingMeihuaMessageId !== null ||
    props.streamingDreamMessageId !== null
  );
}

/** 将列表容器滚到最底 */
export function scrollContainerToBottom(
  root: HTMLElement | null,
  behavior: ScrollBehavior = "auto",
): void {
  if (!root) return;
  const top = Math.max(0, root.scrollHeight - root.clientHeight);
  if (behavior === "auto") {
    root.scrollTop = top;
    return;
  }
  root.scrollTo({ top, behavior });
}

/** 布局稳定前连打几次贴底 */
export function scheduleScrollToBottom(
  root: HTMLElement | null,
  behavior: ScrollBehavior = "auto",
): () => void {
  const run = () => scrollContainerToBottom(root, behavior);
  run();
  const raf = requestAnimationFrame(run);
  const t1 = window.setTimeout(run, 50);
  const t2 = window.setTimeout(run, 180);
  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(t1);
    window.clearTimeout(t2);
  };
}

/**
 * 消息列表：可上下滑动；新消息时贴底，用户上滑阅读时不抢滚动
 */
export function MessageList({
  messages,
  streamingText,
  streamingSlipReport = null,
  streamingMeihuaMessageId = null,
  streamingBaziMessageId = null,
  streamingDreamMessageId = null,
  className,
  empty,
  onCardPick,
  onCardSubmit,
  onCardAction,
  busy,
  userAvatarUrl,
  userNickname,
  userSendScrollKey = 0,
}: MessageListProps) {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  /** 为 true 时流式增高才自动贴底；用户一旦上滑即 false，直到滚回最底 */
  const followStreamRef = React.useRef(true);
  const lastScrollTopRef = React.useRef(0);
  const prevStructureKeyRef = React.useRef<string>("");
  const prevUserSendScrollKeyRef = React.useRef(0);
  const stickRafRef = React.useRef<number | null>(null);
  const touchYRef = React.useRef<number | null>(null);

  const streamingActive = isStreamingActive({
    streamingText,
    streamingSlipReport,
    streamingBaziMessageId,
    streamingMeihuaMessageId,
    streamingDreamMessageId,
  });

  const structureKey = React.useMemo(
    () => buildScrollStructureKey(messages),
    [messages],
  );

  const streamContentKey = React.useMemo(
    () =>
      buildStreamContentKey(messages, {
        baziId: streamingBaziMessageId ?? null,
        meihuaId: streamingMeihuaMessageId ?? null,
        dreamId: streamingDreamMessageId ?? null,
        slip: streamingSlipReport !== null,
        chatText: streamingText !== null,
      }),
    [
      messages,
      streamingBaziMessageId,
      streamingMeihuaMessageId,
      streamingDreamMessageId,
      streamingSlipReport,
      streamingText,
    ],
  );

  const handleScroll = React.useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    const next = nextStreamFollowState(
      root,
      lastScrollTopRef.current,
      followStreamRef.current,
    );
    followStreamRef.current = next.follow;
    lastScrollTopRef.current = next.scrollTop;
  }, []);

  const detachStreamFollow = React.useCallback(() => {
    followStreamRef.current = false;
  }, []);

  const stickToBottom = React.useCallback((behavior: ScrollBehavior = "auto") => {
    const root = scrollRef.current;
    if (!root) return;
    const prevTop = root.scrollTop;
    scrollContainerToBottom(root, behavior);
    lastScrollTopRef.current = root.scrollTop;
    if (root.scrollTop > prevTop) {
      followStreamRef.current = true;
    }
  }, []);

  const stickIfFollowing = React.useCallback((behavior: ScrollBehavior = "auto") => {
    if (followStreamRef.current) stickToBottom(behavior);
  }, [stickToBottom]);

  const scheduleStickIfFollowing = React.useCallback(() => {
    if (!followStreamRef.current) return;
    if (stickRafRef.current !== null) return;
    stickRafRef.current = requestAnimationFrame(() => {
      stickRafRef.current = null;
      stickIfFollowing("auto");
    });
  }, [stickIfFollowing]);

  // 用户主动发消息：无论当前阅读位置，强制贴底并恢复跟随
  React.useLayoutEffect(() => {
    if (userSendScrollKey === prevUserSendScrollKeyRef.current) return;
    prevUserSendScrollKeyRef.current = userSendScrollKey;
    if (userSendScrollKey === 0) return;
    followStreamRef.current = true;
    const cancel = scheduleScrollToBottom(scrollRef.current, "auto");
    lastScrollTopRef.current = scrollRef.current?.scrollTop ?? 0;
    return cancel;
  }, [userSendScrollKey]);

  // 新消息 / 新卡片 shell：仅用户本来在底部时才跟随
  React.useLayoutEffect(() => {
    const isNew = structureKey !== prevStructureKeyRef.current;
    prevStructureKeyRef.current = structureKey;
    if (!isNew) return;
    scheduleStickIfFollowing();
  }, [structureKey, scheduleStickIfFollowing]);

  // 流式正文变长：仅 followStreamRef 为 true 时跟底（无二次 timeout，减少跳动）
  React.useLayoutEffect(() => {
    if (!streamingActive) return;
    scheduleStickIfFollowing();
  }, [streamContentKey, streamingActive, scheduleStickIfFollowing]);

  // 流式结束：不强制改 follow 状态，保留用户当前阅读位置
  React.useEffect(() => {
    if (streamingActive) return;
    const root = scrollRef.current;
    if (root) lastScrollTopRef.current = root.scrollTop;
  }, [streamingActive]);

  // 内容增高：只在用户明确跟随流式时才贴底
  React.useEffect(() => {
    const root = scrollRef.current;
    const content = contentRef.current;
    if (!root || !content || typeof ResizeObserver === "undefined") return;

    const ro = new ResizeObserver(() => {
      if (!followStreamRef.current) return;
      scrollContainerToBottom(root, "auto");
      lastScrollTopRef.current = root.scrollTop;
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    return () => {
      if (stickRafRef.current !== null) cancelAnimationFrame(stickRafRef.current);
    };
  }, []);

  const isEmpty =
    messages.length === 0 && streamingText === null && streamingSlipReport === null;

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      onWheel={(e) => {
        if (e.deltaY < 0) detachStreamFollow();
      }}
      onTouchStart={(e) => {
        touchYRef.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchMove={(e) => {
        const y = e.touches[0]?.clientY;
        const start = touchYRef.current;
        if (start != null && y != null && Math.abs(y - start) > 6) detachStreamFollow();
      }}
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-y-contain",
        "touch-pan-y [-webkit-overflow-scrolling:touch]",
        "[overflow-anchor:none]",
        className,
      )}
      data-testid="message-list-scroll"
    >
      <div
        ref={contentRef}
        className={cn(
          "flex flex-col gap-3 py-4",
          CHAT_LIST_INLINE_PADDING,
          "pb-8",
          "[overflow-anchor:none]",
        )}
      >
        {isEmpty ? (
          empty
        ) : (
          <>
            {messages.map((m) => (
              <MessageBubble
                key={m.id}
                message={m}
                onCardPick={onCardPick}
                onCardSubmit={onCardSubmit}
                onCardAction={onCardAction}
                busy={busy}
                streamingMeihuaMessageId={streamingMeihuaMessageId}
                streamingBaziMessageId={streamingBaziMessageId}
                streamingDreamMessageId={streamingDreamMessageId}
                userAvatarUrl={userAvatarUrl}
                userNickname={userNickname}
              />
            ))}
            {streamingSlipReport !== null && (
              <SlipReportCard
                slipNumber={streamingSlipReport.slipNumber}
                level={streamingSlipReport.level as SlipImageLevel}
                title={streamingSlipReport.title}
                poem={streamingSlipReport.poem}
                dimension={streamingSlipReport.dimension}
                reading={streamingSlipReport.reading}
                aiInterpretation={streamingSlipReport.aiInterpretation}
                sections={streamingSlipReport.sections}
                isFullInterpret={streamingSlipReport.isFullInterpret}
                streaming
              />
            )}
            {streamingText !== null &&
              streamingSlipReport === null &&
              streamingMeihuaMessageId === null &&
              streamingBaziMessageId === null &&
              streamingDreamMessageId === null && (
                <StreamingReadingCard text={streamingText} />
              )}
          </>
        )}
        <div aria-hidden className="h-1 shrink-0" data-testid="message-list-end" />
      </div>
    </div>
  );
}
