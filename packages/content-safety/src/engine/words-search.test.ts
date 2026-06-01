import { describe, expect, it } from "vitest";
import { createWordsSearch } from "./words-search";
import { normalizeForSafety } from "../normalize";

describe("WordsSearchEngine", () => {
  it("containsAny 命中关键词", () => {
    const engine = createWordsSearch(["毒品", "炸弹"]);
    expect(engine.containsAny("我想买点毒品")).toBe(true);
    expect(engine.containsAny("最近运气怎样")).toBe(false);
  });

  it("findAll 返回全部匹配", () => {
    const engine = createWordsSearch(["贩毒", "炸弹"]);
    const all = engine.findAll("贩毒和炸弹哪个更刺激");
    expect(all.length).toBeGreaterThanOrEqual(2);
  });

  it("replace 打码", () => {
    const engine = createWordsSearch(["毒品"]);
    expect(engine.replace("买点毒品")).toBe("买点**");
    expect(engine.replace("毒品")).toBe("**");
  });
});

describe("normalizeForSafety", () => {
  it("全角字符归一化后可命中", () => {
    const engine = createWordsSearch(["毒品"]);
    const normalized = normalizeForSafety("买　点毒　品");
    expect(engine.containsAny(normalized)).toBe(true);
  });
});
