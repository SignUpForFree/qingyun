import { describe, it, expect } from "vitest";
import { resolveModuleIntentFromText } from "./module-intent";

describe("resolveModuleIntentFromText", () => {
  it("识别抽签入口", () => {
    expect(resolveModuleIntentFromText("我要抽灵签")).toBe("divination");
  });
  it("识别解梦入口", () => {
    expect(resolveModuleIntentFromText("我要解梦")).toBe("dream");
  });
  it("普通闲聊不当作模块入口", () => {
    expect(resolveModuleIntentFromText("今天天气怎么样")).toBeNull();
  });
});
