import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BAZI_SLOT_DELIMITERS } from "@/lib/ai/prompts/bazi-report-template";
import { BaziResultCard } from "./BaziResultCard";

const baseChart = {
  pillars: {
    year: { gan: "甲" as const, zhi: "子" as const },
    month: { gan: "乙" as const, zhi: "丑" as const },
    day: { gan: "丙" as const, zhi: "寅" as const },
    hour: { gan: "丁" as const, zhi: "卯" as const },
  },
  fiveElements: { 金: 1, 木: 3, 水: 2, 火: 1, 土: 1 } as const,
  dayMaster: "丙",
  tenGods: { year: "正官" as const, month: "偏财" as const, hour: "比肩" as const },
  currentLuck: "戊辰",
};

const structuredReport = [
  BAZI_SLOT_DELIMITERS.part1,
  "用户名：测试",
  BAZI_SLOT_DELIMITERS.part2_wuxing,
  "五行个数：金1 木3",
  BAZI_SLOT_DELIMITERS.part3,
  "性格解读。",
].join("\n");

describe("BaziResultCard (design §8)", () => {
  it("冻结模板：八字排盘标题下嵌入命盘，五行槽在其后", () => {
    render(
      <BaziResultCard chart={baseChart} focus="事业学业" aiText={structuredReport} />,
    );
    expect(screen.getByRole("heading", { level: 2, name: /八字排盘/ })).toBeInTheDocument();
    expect(screen.getByText("命 盘")).toBeInTheDocument();
    expect(screen.getByTestId("bazi-slot-part2_wuxing")).toHaveTextContent("五行个数");
    const chart = screen.getByTestId("bazi-chart-panel");
    const wuxing = screen.getByTestId("bazi-slot-part2_wuxing");
    expect(
      chart.compareDocumentPosition(wuxing) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    for (const k of ["year", "month", "day", "hour"]) {
      expect(screen.getByTestId(`bazi-pillar-${k}`)).toBeInTheDocument();
    }
  });

  it("四柱横排顺序为时→日→月→年（左→右）", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText={structuredReport} />);
    const row = screen.getByTestId("bazi-pillars");
    const cells = ["hour", "day", "month", "year"].map((k) =>
      screen.getByTestId(`bazi-pillar-${k}`),
    );
    for (let i = 0; i < cells.length - 1; i++) {
      expect(
        (row.compareDocumentPosition(cells[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ).toBe(true);
      expect(
        (cells[i]!.compareDocumentPosition(cells[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ).toBe(true);
    }
  });

  it("4 柱里干支拆开渲染", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText={structuredReport} />);
    const yearCell = screen.getByTestId("bazi-pillar-year");
    expect(yearCell.textContent).toContain("甲");
    expect(yearCell.textContent).toContain("子");
    expect(yearCell.textContent).toContain("年 柱");
    expect(yearCell.textContent).toContain("正官");
    const hourCell = screen.getByTestId("bazi-pillar-hour");
    expect(hourCell.textContent).toContain("丁");
    expect(hourCell.textContent).toContain("卯");
  });

  it("日柱标 日 主 而非十神", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText={structuredReport} />);
    const dayCell = screen.getByTestId("bazi-pillar-day");
    expect(dayCell.textContent).toContain("日 主");
  });

  it("五行 stack bar + 5 个 label", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText={structuredReport} />);
    const fe = screen.getByTestId("bazi-fiveelements");
    for (const w of ["金", "木", "水", "火", "土"]) {
      expect(fe.textContent).toContain(w);
    }
    // count 数字
    expect(fe.textContent).toMatch(/3/); // 木 3
  });

  it("无 favorableGods → 显示当前大运 fallback", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText={structuredReport} />);
    expect(screen.getByText(/当 前 大 运/)).toBeInTheDocument();
    expect(screen.getByText(/戊辰/)).toBeInTheDocument();
  });

  it("有 favorableGods → 替代大运行渲染喜用神", () => {
    render(
      <BaziResultCard
        chart={{ ...baseChart, favorableGods: ["火", "木"] }}
        focus="x"
        aiText={structuredReport}
      />,
    );
    expect(screen.getByText(/喜 用 神/)).toBeInTheDocument();
    expect(screen.getByText(/火、木/)).toBeInTheDocument();
    expect(screen.queryByText(/当 前 大 运/)).toBeNull();
  });

  it("AI 文本 Markdown 渲染（## 标题不裸露）", () => {
    render(
      <BaziResultCard
        chart={baseChart}
        focus="x"
        aiText={"## 第十部分：命局总结\n\n**优点：** 执行力强\n\n> **忠告** 修身养性"}
      />,
    );
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("第十部分：命局总结");
    expect(screen.getByText("优点", { selector: "strong" })).toBeTruthy();
    expect(screen.queryByText(/^##/)).toBeNull();
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it("有 ownerLabel + birthSummary → 命盘副标题渲染", () => {
    render(
      <BaziResultCard
        chart={baseChart}
        focus="综合运势"
        aiText={structuredReport}
        ownerLabel="任亮"
        birthSummary="丁丑年 三月初七 辰时"
      />,
    );
    expect(screen.getByText(/任亮/)).toBeInTheDocument();
    expect(screen.getByText(/丁丑年 三月初七/)).toBeInTheDocument();
  });

  it("提供 onExplain → 渲染 CTA 按钮", () => {
    const onExplain = vi.fn();
    render(
      <BaziResultCard chart={baseChart} focus="x" aiText="y" onExplain={onExplain} />,
    );
    const cta = screen.getByTestId("bazi-explain-cta");
    expect(cta.textContent).toMatch(/读.*细.*说.*命.*盘/);
    fireEvent.click(cta);
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it("不提供 onExplain → 不渲染 CTA", () => {
    render(<BaziResultCard chart={baseChart} focus="x" aiText="y" />);
    expect(screen.queryByTestId("bazi-explain-cta")).toBeNull();
  });

  it("流式且无正文时显示思考中...", () => {
    render(
      <BaziResultCard chart={baseChart} focus="事业学业" aiText="" readingStreaming />,
    );
    expect(screen.getByText("思考中...")).toBeInTheDocument();
  });
});
