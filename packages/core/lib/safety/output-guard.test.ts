import { describe, expect, it } from "vitest";
import { createSafetyCheckerFromStrings } from "./adapter";
import { guardAiOutput } from "./output-guard";

describe("guardAiOutput", () => {
  it("干净输出通过", () => {
    const checker = createSafetyCheckerFromStrings({
      hard: "毒品\n炸弹",
      soft: "自杀",
    });
    // adapter singleton 不影响直接 guard if we use inline - guardAiOutput uses singleton
    // test via createSafetyCheckerFromStrings on checker directly
    const r = checker.classifyOutput("今天适合静一静");
    expect(r.level).toBe("ok");
  });

  it("违规输出 hard", () => {
    const checker = createSafetyCheckerFromStrings({
      hard: "毒品",
      soft: "",
    });
    expect(checker.classifyOutput("涉及毒品").level).toBe("hard");
  });
});

describe("guardAiOutput singleton", () => {
  it("使用词库文件检测", () => {
    const r = guardAiOutput("正常回复");
    expect(r.ok).toBe(true);
  });
});
