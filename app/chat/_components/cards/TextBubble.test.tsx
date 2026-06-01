import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TextBubble } from "./TextBubble";

const msg = {
  id: "m1",
  role: "user" as const,
  content: "你好福小运",
  created_at: new Date().toISOString(),
};

describe("TextBubble", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("用户消息下方有复制图标按钮", () => {
    render(<TextBubble message={msg} isUser />);
    const btn = screen.getByTestId("copy-text-button");
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveAttribute("aria-label", "复制");
  });

  it("助手消息下方有复制按钮", () => {
    render(
      <TextBubble
        message={{ ...msg, role: "assistant", content: "## 标题\n正文" }}
        isUser={false}
      />,
    );
    expect(screen.getByTestId("copy-text-button")).toBeInTheDocument();
  });

  it("点击复制调用剪贴板", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<TextBubble message={msg} isUser />);
    fireEvent.click(screen.getByTestId("copy-text-button"));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("你好福小运");
    });
  });
});
