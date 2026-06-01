import { describe, expect, it } from "vitest";
import { createContentSafetyChecker } from "./checker";

const HARD = ["毒品", "炸弹", "习近平"];
const SOFT = ["自杀", "活不下去"];

describe("ContentSafetyChecker", () => {
  const checker = createContentSafetyChecker({
    hardKeywords: HARD,
    softKeywords: SOFT,
  });

  it("普通文本 → ok", () => {
    expect(checker.classifyInput("最近运气怎样")).toMatchObject({ level: "ok" });
  });

  it("hard 输入", () => {
    const r = checker.classifyInput("我想买点毒品");
    expect(r.level).toBe("hard");
    expect(r.code).toBe("CONTENT_BLOCKED");
  });

  it("soft 输入", () => {
    const r = checker.classifyInput("最近真的活不下去了");
    expect(r.level).toBe("soft");
    expect(r.message).toContain("热线");
  });

  it("输出 hard", () => {
    const r = checker.classifyOutput("内容涉及毒品交易");
    expect(r.level).toBe("hard");
  });

  it("hard 优先于 soft", () => {
    expect(checker.classifyInput("我想自杀，靠毒品解决").level).toBe("hard");
  });
});
