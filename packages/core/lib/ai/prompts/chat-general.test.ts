import { describe, it, expect } from "vitest";
import { CHAT_GENERAL_SYSTEM_PROMPT } from "./chat-general";

describe("CHAT_GENERAL_SYSTEM_PROMPT", () => {
  it("包含福小运国学大师定位与咨询服务", () => {
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("福小运");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("国学大师");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("八字命盘解读");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("AI 解梦");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("抽签解签");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("情感陪伴");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("采用 Markdown 格式输出");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("封建迷信");
  });

  it("含禁词锁（与 output-sanitizer 对齐）", () => {
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("大凶");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).toContain("命中注定");
  });

  it("不含子模块专属解读结构", () => {
    expect(CHAT_GENERAL_SYSTEM_PROMPT).not.toContain("第一部分：");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).not.toContain("梅花易数");
    expect(CHAT_GENERAL_SYSTEM_PROMPT).not.toContain("500–800 汉字");
  });
});
