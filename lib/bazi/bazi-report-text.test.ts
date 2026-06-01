import { describe, it, expect } from "vitest";
import { splitBaziReportAtPart2, stripFourPillarsTableSection } from "./bazi-report-text";

describe("bazi-report-text", () => {
  it("去掉四柱八字标题与管道表", () => {
    const raw = [
      "## 第二部分：八字排盘 & 五行总解析",
      "### 四柱八字",
      "| 柱位 | 天干 | 地支 |",
      "|---|---|---|",
      "| 年柱 | 甲 (木) | 戌 (土) |",
      "2. 五行个数：金0 木1",
    ].join("\n");
    const out = stripFourPillarsTableSection(raw);
    expect(out).not.toContain("四柱八字");
    expect(out).not.toContain("| 柱位 |");
    expect(out).toContain("五行个数");
  });

  it("在第二部分前拆分报告", () => {
    const raw = [
      "## 第一部分：",
      "用户名：测试",
      "## 第二部分：八字排盘 & 五行总解析",
      "五行偏弱。",
      "## 第三部分：十神",
    ].join("\n\n");
    const { beforePart2, part2AndAfter } = splitBaziReportAtPart2(raw);
    expect(beforePart2).toContain("第一部分");
    expect(beforePart2).not.toContain("第二部分");
    expect(part2AndAfter).toContain("第二部分");
    expect(part2AndAfter).toContain("第三部分");
  });
});
