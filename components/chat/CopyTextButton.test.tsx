import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CopyTextButton } from "./CopyTextButton";

describe("CopyTextButton", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("空文本不渲染", () => {
    const { container } = render(<CopyTextButton text="  " />);
    expect(container.firstChild).toBeNull();
  });

  it("点击后显示「复制成功」提示 2 秒后消失", async () => {
    vi.useFakeTimers();
    render(<CopyTextButton text="测试内容" />);
    const btn = screen.getByTestId("copy-text-button");
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(screen.getByTestId("copy-tip")).toHaveTextContent("复制成功");
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByTestId("copy-tip")).toBeNull();
    vi.useRealTimers();
  });
});
