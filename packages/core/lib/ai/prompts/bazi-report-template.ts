/**
 * 八字详解报告 — 冻结版式（只读）
 *
 * 标题与命盘位置由前端模板渲染，LLM 仅填充 SLOT 正文。
 * 每请求在 parse 时得到独立 slots 对象，无共享可变全局状态。
 */

export const BAZI_REPORT_SLOT_IDS = [
  "part1",
  "part2_wuxing",
  "part3",
  "part4",
  "part5",
  "part6",
  "part7",
  "part8",
  "part9",
  "part10",
] as const;

export type BaziReportSlotId = (typeof BAZI_REPORT_SLOT_IDS)[number];

/** LLM 输出分界标记（勿改，与 prompt 一致） */
export const BAZI_SLOT_DELIMITERS: Record<BaziReportSlotId, string> = {
  part1: "===BAZI_SLOT_PART1===",
  part2_wuxing: "===BAZI_SLOT_PART2_WUXING===",
  part3: "===BAZI_SLOT_PART3===",
  part4: "===BAZI_SLOT_PART4===",
  part5: "===BAZI_SLOT_PART5===",
  part6: "===BAZI_SLOT_PART6===",
  part7: "===BAZI_SLOT_PART7===",
  part8: "===BAZI_SLOT_PART8===",
  part9: "===BAZI_SLOT_PART9===",
  part10: "===BAZI_SLOT_PART10===",
};

export type BaziReportSectionKind = "title" | "heading" | "chart" | "slot";

export interface BaziReportSectionDef {
  id: string;
  kind: BaziReportSectionKind;
  /** 冻结标题（kind 为 title / heading 时） */
  title?: string;
  headingLevel?: 1 | 2;
  slot?: BaziReportSlotId;
}

/** 报告版式：顺序即页面顺序，命盘固定在「八字排盘」标题正下方 */
export const BAZI_REPORT_TEMPLATE: readonly BaziReportSectionDef[] = [
  { id: "doc_title", kind: "title", title: "用户专属八字详解报告", headingLevel: 1 },
  { id: "h_part1", kind: "heading", title: "用户基本信息", headingLevel: 2 },
  { id: "s_part1", kind: "slot", slot: "part1" },
  { id: "h_part2", kind: "heading", title: "八字排盘 & 五行总解析", headingLevel: 2 },
  { id: "chart", kind: "chart" },
  { id: "s_part2", kind: "slot", slot: "part2_wuxing" },
  { id: "h_part3", kind: "heading", title: "十神深度心性解读", headingLevel: 2 },
  { id: "s_part3", kind: "slot", slot: "part3" },
  { id: "h_part4", kind: "heading", title: "四大核心分项解读", headingLevel: 2 },
  { id: "s_part4", kind: "slot", slot: "part4" },
  { id: "h_part5", kind: "heading", title: "六亲缘分解析", headingLevel: 2 },
  { id: "s_part5", kind: "slot", slot: "part5" },
  { id: "h_part6", kind: "heading", title: "当前大运深度拆解", headingLevel: 2 },
  { id: "s_part6", kind: "slot", slot: "part6" },
  { id: "h_part7", kind: "heading", title: "近两年流年运势", headingLevel: 2 },
  { id: "s_part7", kind: "slot", slot: "part7" },
  { id: "h_part8", kind: "heading", title: "开运干货", headingLevel: 2 },
  { id: "s_part8", kind: "slot", slot: "part8" },
  { id: "h_part9", kind: "heading", title: "贵人与小人", headingLevel: 2 },
  { id: "s_part9", kind: "slot", slot: "part9" },
  { id: "h_part10", kind: "heading", title: "命局总结 + 人生忠告", headingLevel: 2 },
  { id: "s_part10", kind: "slot", slot: "part10" },
] as const;

/** 写入 system prompt 的输出规约（标题由页面冻结，模型禁止自造 ## 章节） */
export const BAZI_REPORT_OUTPUT_RULES = [
  "=====输出格式（槽位填充，禁止自造章节标题）=====",
  "章节标题由页面固定展示，你**不要**输出任何 ## / ### 章节标题（如「第一部分」「八字排盘」「贵人与小人」「开运干货」等），禁止重复输出与页面相同的标题行。",
  "禁止出现「玄学」字样；开运建议直接写清单正文即可。",
  "只按下列顺序输出 10 个槽位，每个槽位以唯一分界行开头，紧跟该段正文（Markdown 列表/加粗/表格均可）：",
  "",
  ...BAZI_REPORT_SLOT_IDS.map((id, i) => {
    const labels: Record<BaziReportSlotId, string> = {
      part1: "槽位1·用户基本信息（用户名、出生年月日公历/农历）",
      part2_wuxing:
        "槽位2·五行总解析（勿四柱表；写五行个数/能量/强弱/缺失、日主、身强身弱、命格等级）",
      part3: "槽位3·十神心性（别人眼中的你、真实内心、优缺点、内耗）",
      part4: "槽位4·四大分项（性格/事业财运/婚姻感情/健康，围绕本次 focus）",
      part5: "槽位5·六亲缘分",
      part6:
        "槽位6·当前大运（建议用 Markdown 四列表格：大运|年龄|运势等级|运程解读；只写当前运+未来2步共3行；运程解读列每行≥30字且禁止留空）",
      part7: "槽位7·近两年流年（仅今年及往后）",
      part8: "槽位8·开运干货（行业/颜色/方位/饰品/作息）",
      part9: "槽位9·贵人与小人",
      part10: "槽位10·命局总结与人生忠告",
    };
    return `${i + 1}. 先单独一行写 ${BAZI_SLOT_DELIMITERS[id]} 再写${labels[id]}`;
  }),
  "",
  "示例片段：",
  "===BAZI_SLOT_PART1===",
  "用户名：小雅",
  "出生年月日：…",
  "",
  "===BAZI_SLOT_PART2_WUXING===",
  "五行完整统计：…",
].join("\n");
