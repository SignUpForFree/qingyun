import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { BAZI_SLOT_DELIMITERS } from "@/lib/ai/prompts/bazi-report-template";
import { BaziStructuredReport } from "./BaziStructuredReport";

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

const dayunMeta = [
  { pillar: "乙未", startAge: 22, endAge: 31, fortune: "大吉" as const },
  { pillar: "丙申", startAge: 32, endAge: 41, fortune: "平" as const },
];

describe("BaziStructuredReport", () => {
  it("冻结标题下固定渲染命盘，槽位4先出现也不位移", () => {
    const aiText = [
      BAZI_SLOT_DELIMITERS.part4,
      "婚姻内容",
      BAZI_SLOT_DELIMITERS.part2_wuxing,
      "五行齐全",
      BAZI_SLOT_DELIMITERS.part1,
      "用户名：11",
    ].join("\n");

    render(
      <BaziStructuredReport chart={baseChart} focus="感情姻缘" aiText={aiText} />,
    );

    expect(screen.getByText("用户专属八字详解报告")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /八字排盘/ })).toBeInTheDocument();
    expect(screen.getByTestId("bazi-chart-panel")).toBeInTheDocument();
    expect(screen.getByTestId("bazi-slot-part2_wuxing")).toHaveTextContent("五行齐全");

    const chart = screen.getByTestId("bazi-chart-panel");
    const part4 = screen.getByTestId("bazi-slot-part4");
    expect(
      chart.compareDocumentPosition(part4) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it("流式开始前仅展示报告总标题，不预先露出后续章节", () => {
    render(
      <BaziStructuredReport chart={baseChart} focus="综合运势" aiText="" readingStreaming />,
    );
    expect(screen.getByTestId("bazi-structured-report")).toBeInTheDocument();
    expect(screen.getByText("用户专属八字详解报告")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /八字排盘/ })).toBeNull();
    expect(screen.queryByText("六亲缘分解析")).toBeNull();
    expect(screen.queryByTestId("bazi-chart-panel")).toBeNull();
  });

  it("流式进行中仅展示已开始的块", () => {
    const aiText = `${BAZI_SLOT_DELIMITERS.part1}\n用户名：11`;
    render(
      <BaziStructuredReport
        chart={baseChart}
        focus="综合运势"
        aiText={aiText}
        readingStreaming
      />,
    );
    expect(screen.getByRole("heading", { name: /用户基本信息/ })).toBeInTheDocument();
    expect(screen.queryByText("六亲缘分解析")).toBeNull();
    expect(screen.queryByText("开运干货")).toBeNull();
  });

  it("大运槽位空解读列由引擎表兜底填充", () => {
    const aiText = [
      BAZI_SLOT_DELIMITERS.part6,
      "| 大运 | 年龄 | 运势等级 | 运程解读 |",
      "|---|---|---|---|",
      "| 乙未 | 22-31岁 | 大吉 | 乙未运程详解内容 |",
      "| 丙申 | 32-41岁 | 平 | |",
    ].join("\n");
    render(
      <BaziStructuredReport
        chart={{
          ...baseChart,
          dayunWithFortune: dayunMeta,
          currentDayunPillar: "乙未",
          currentLuck: "乙未",
        }}
        focus="综合运势"
        aiText={aiText}
      />,
    );
    expect(screen.getByTestId("bazi-dayun-table")).toBeInTheDocument();
    expect(screen.getByText(/乙未运程详解/)).toBeInTheDocument();
    expect(screen.getByTestId("bazi-dayun-row-乙未")).toBeInTheDocument();
    expect(within(screen.getByTestId("bazi-dayun-row-乙未")).getByTestId("bazi-dayun-pillar")).toHaveTextContent("乙未");
  });

  it("槽位内重复标题与玄学词被清洗", () => {
    const aiText = [
      BAZI_SLOT_DELIMITERS.part8,
      "### 玄学开运干货",
      "开运干货清单",
      "- 幸运行业：教育",
      BAZI_SLOT_DELIMITERS.part9,
      "贵人与小人",
      "命中贵人：长辈",
    ].join("\n");
    render(<BaziStructuredReport chart={baseChart} focus="综合运势" aiText={aiText} />);
    expect(screen.getByRole("heading", { name: "开运干货" })).toBeInTheDocument();
    expect(screen.queryByText("玄学开运干货")).toBeNull();
    expect(screen.queryByText("开运干货清单")).toBeNull();
    expect(screen.getAllByRole("heading", { name: "贵人与小人" })).toHaveLength(1);
  });
});
