import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { copyTextToClipboard } from "./copy-text";

describe("copyTextToClipboard", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("空文本返回 false", async () => {
    expect(await copyTextToClipboard("   ")).toBe(false);
  });

  it("成功写入剪贴板", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyTextToClipboard("你好")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("你好");
  });
});
