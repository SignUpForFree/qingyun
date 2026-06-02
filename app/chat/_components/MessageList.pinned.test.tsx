import { render } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { MessageList } from "./MessageList";
import type { DisplayMessage } from "./MessageBubble";

describe("MessageList scroll pin during streaming", () => {
  beforeEach(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
  });

  it("流式仅加长同条消息正文时，用户上滑后不再被拽回底部", () => {
    const base: DisplayMessage[] = [
      { id: "u1", role: "user", content: "你好", created_at: "2026-01-01" },
      { id: "a1", role: "assistant", content: "短", created_at: "2026-01-02" },
    ];

    const { rerender } = render(
      <MessageList messages={base} streamingText="流式开头" />,
    );

    const root = document.querySelector(
      '[data-testid="message-list-scroll"]',
    ) as HTMLDivElement;
    Object.defineProperty(root, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(root, "clientHeight", { value: 400, configurable: true });
    root.scrollTop = 100;
    root.dispatchEvent(new Event("scroll", { bubbles: true }));
    expect(root.scrollTop).toBe(100);

    const pinnedScrollTop = root.scrollTop;

    rerender(
      <MessageList messages={base} streamingText={`流式开头${"长".repeat(500)}`} />,
    );

    expect(root.scrollTop).toBe(pinnedScrollTop);
  });

  it("用户贴底时流式加长仍会跟随到底部", () => {
    const base: DisplayMessage[] = [
      { id: "a1", role: "assistant", content: "a", created_at: "2026-01-01" },
    ];

    const { rerender } = render(
      <MessageList messages={base} streamingText="streaming" />,
    );

    const root = document.querySelector(
      '[data-testid="message-list-scroll"]',
    ) as HTMLDivElement;
    Object.defineProperty(root, "scrollHeight", { value: 1500, configurable: true });
    Object.defineProperty(root, "clientHeight", { value: 400, configurable: true });
    root.scrollTop = 1100;

    rerender(
      <MessageList
        messages={base}
        streamingText={"streaming ".repeat(80)}
      />,
    );

    expect(root.scrollTop).toBe(1100);
  });
});
