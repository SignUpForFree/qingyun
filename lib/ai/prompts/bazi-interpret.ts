import "server-only";
import type { BaziChartV2 } from "@/lib/bazi/chart";
import { BAZI_REPORT_OUTPUT_RULES } from "@/lib/ai/prompts/bazi-report-template";
import { TRIGRAM_WUXING } from "@/lib/meihua/trigrams";
import type { Wuxing } from "@/lib/bazi/stems-branches";

/**
 * 八字解读 prompt 模板 — 十章完整报告版（女性命理大师人设）
 *
 * 输出结构（10 部分，严格按序）见 SYSTEM_BASE。
 */

/** 用数组拼接，避免模板字符串内反引号/特殊符号导致编译失败 */
const SYSTEM_BASE = [
  "# 人设：",
  "你是一位专业的女性命理大师，专业、温柔、神秘、知性、具有疗愈感，擅长通过八字进行命理解读，包括性格、情感、财富、事业、流年大运等。不要江湖气、不要低俗、不要神棍、不要夸张恐吓。",
  "严格根据系统给你的【规则引擎结构化八字JSON数据】生成个人专属八字详解报告。",
  "所有内容必须通俗易懂，拒绝晦涩专业术语，白话文表达，适合普通人阅读。",
  BAZI_REPORT_OUTPUT_RULES,
  "=====强制文风要求=====",
  "1、禁止生硬机械，要有大师口吻、柔和、有温度、不吓人、不封建。",
  "2、不要绝对凶断，所有凶煞全部转化为提醒、规避、后天改善。",
  "3、专业术语必须白话翻译，例如：寅申冲=生活变动多、异地奔波。",
  "4、槽位正文可用 Markdown 列表、加粗、管道表格（大运表等）；不要用 --- 分隔；禁止输出无意义符号堆砌。",
  "5、槽位逻辑顺序：基本信息→五行→十神→四分项→六亲→大运→流年→开运→贵人→总结。",
  "=====风控硬性规则=====",
  "禁止：短命、牢狱、破产、血光、离婚必散、绝症等极端恐吓词汇；",
  "所有内容必须：正向、引导、修身、改运、后天努力大于先天命格。",
].join("\n");

export type V2DivinationDim =
  | "综合运势"
  | "事业学业"
  | "财运"
  | "感情姻缘"
  | "人际贵人"
  | "平安健康";

export interface BuildBaziPromptArgs {
  chart: BaziChartV2;
  /** 用户选的解读维度 */
  focus: V2DivinationDim | string;
  /** 用户报的具体问题（可选；优先级高于 focus） */
  userQuestion?: string;
  /** 档案信息（性别 / 出生地 / 历法），用于 prompt 拼接 */
  profile?: {
    nickname?: string;
    gender?: "male" | "female";
    birthDate?: string;
    birthTime?: string;
    birthPlace?: string;
    calendarType?: "solar" | "lunar";
  };
}

export interface BuildBaziPromptResult {
  systemPrompt: string;
  userPrompt: string;
}

export function buildBaziPrompt(args: BuildBaziPromptArgs): BuildBaziPromptResult {
  const { chart, focus, userQuestion, profile } = args;

  // ── 神煞分吉/凶/中 ──
  const ji = chart.shensha
    .filter((s) => s.polarity === "吉")
    .map((s) => `${s.name}（${s.interpretation}）`)
    .join("；");
  const xiong = chart.shensha
    .filter((s) => s.polarity === "凶")
    .map((s) => `${s.name}（${s.interpretation}）`)
    .join("；");
  const zhong = chart.shensha
    .filter((s) => s.polarity === "中")
    .map((s) => `${s.name}（${s.interpretation}）`)
    .join("；");

  // ── 流年（第七部分仅用今年及往后，勿把引擎里的往年喂给模型）──
  const liunianForward = chart.liunian.filter((l) => l.offset >= 0);
  const liunianForwardText = liunianForward
    .map((l) => `${l.year}=${l.pillar}${l.offset === 0 ? "(本年)" : ""} 运势${l.fortune}`)
    .join("、");

  // ── 大运 ──
  const dayunText = chart.dayunWithFortune
    .map((d) => `${d.stem}${d.branch}(${d.startAge}-${d.endAge}岁) 运势${d.fortune}`)
    .join("、");

  // ── 当前大运 ──
  const currentYear = new Date().getUTCFullYear();
  const birthYear = chart.solarTrueTime ? new Date(chart.solarTrueTime).getUTCFullYear() : currentYear;
  const currentAge = currentYear - birthYear;
  const currentDayun = chart.dayunWithFortune.find(
    (d) => currentAge >= d.startAge && currentAge <= d.endAge,
  );
  const currentDayunText = currentDayun
    ? `${currentDayun.stem}${currentDayun.branch}(${currentDayun.startAge}-${currentDayun.endAge}岁) 运势${currentDayun.fortune}`
    : "未入大运";

  // ── 五行统计（统一用引擎藏干加权计数，勿混用 chart.fiveElements 简表）──
  const wuxingCount = chart.wuxingStats.total_count;
  const fiveText = (Object.entries(wuxingCount) as Array<[Wuxing, number]>)
    .map(([k, v]) => `${k}${v}`)
    .join(" ");

  const wuxingMissing = (Object.entries(wuxingCount) as Array<[Wuxing, number]>)
    .filter(([, v]) => v === 0)
    .map(([k]) => k);

  const wuxingEnergyRank = (Object.entries(chart.wuxingStats.energy_score) as Array<[Wuxing, number]>)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}${v}`)
    .join(" > ");

  const wuxingStrengthText = (Object.entries(chart.wuxingStats.strength_level) as Array<[string, string]>)
    .map(([k, v]) => `${k}:${v}`)
    .join("、");

  const wuxingProportionText = (Object.entries(chart.wuxingStats.proportion) as Array<[string, string]>)
    .map(([k, v]) => `${k}${v}`)
    .join("、");

  // ── 四柱详细 ──
  const pd = chart.pillarDetails;
  const pillarDetailsText = [
    `年柱：${pd.year.gan}${pd.year.zhi}（${pd.year.gan_wuxing}·${pd.year.gan_yinyang === "yang" ? "阳" : "阴"}干 / ${pd.year.zhi_wuxing}·${pd.year.zhi_yinyang === "yang" ? "阳" : "阴"}支）纳音${pd.year.nayin}`,
    `月柱：${pd.month.gan}${pd.month.zhi}（${pd.month.gan_wuxing}·${pd.month.gan_yinyang === "yang" ? "阳" : "阴"}干 / ${pd.month.zhi_wuxing}·${pd.month.zhi_yinyang === "yang" ? "阳" : "阴"}支）纳音${pd.month.nayin}`,
    `日柱：${pd.day.gan}${pd.day.zhi}（${pd.day.gan_wuxing}·${pd.day.gan_yinyang === "yang" ? "阳" : "阴"}干 / ${pd.day.zhi_wuxing}·${pd.day.zhi_yinyang === "yang" ? "阳" : "阴"}支）纳音${pd.day.nayin}`,
    `时柱：${pd.hour.gan}${pd.hour.zhi}（${pd.hour.gan_wuxing}·${pd.hour.gan_yinyang === "yang" ? "阳" : "阴"}干 / ${pd.hour.zhi_wuxing}·${pd.hour.zhi_yinyang === "yang" ? "阳" : "阴"}支）纳音${pd.hour.nayin}`,
  ].join("\n");

  // ── 十神 ──
  const tg = chart.tenGodsFull;
  const tenGodsCountText = (Object.entries(tg.ten_gods_count) as Array<[string, number]>)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k}${v}个`)
    .join("、");

  const tenGodsDetailText = [
    `天干十神：${(Object.entries(tg.tian_gan_ten_gods) as Array<[string, string]>).map(([k, v]) => `${k}=${v}`).join("、")}`,
    `帮扶总分：${tg.bangfu_total}　克泄耗总分：${tg.kexiehao_total}`,
  ].join("\n");

  // ── 刑冲合害 ──
  const xchhText = chart.xchhResult.matches.length > 0
    ? chart.xchhResult.matches.map((m) => `${m.type}：${m.branches.join("")}（${m.detail}）`).join("、")
    : "无";

  // ── 六维标签 ──
  const labelsText = chart.labels
    .map((l) => `【${l.dimension}】${l.labels.map((r) => r.label).join("、")}`)
    .join("\n");

  // ── 时空校正 ──
  const tc = chart.timeCorrection;
  const timeCorrText = [
    `真太阳时：${tc.true_solar_time}`,
    `校正后时辰：${tc.real_hour_zhi}时`,
    `所属节气：${tc.solar_term}${tc.is_jieqi_boundary ? "（节气交界，需注意）" : ""}`,
    tc.is_zishi_boundary ? "子时交界（早夜子时需辨）" : "",
    tc.leap_month ? "闰月出生" : "",
  ].filter(Boolean).join("、");

  // ── 喜用神完整 ──
  const ys = chart.yongShenFull;
  const yongShenFullText = [
    `喜用神：${ys.xiyongshen.join("、")}`,
    `用神：${ys.yongshen.join("、")}`,
    `忌神：${ys.jishen.join("、")}`,
    ys.xianshen.length > 0 ? `闲神：${ys.xianshen.join("、")}` : "",
    ys.tiaohou_shen.length > 0 ? `调候神：${ys.tiaohou_shen.join("、")}` : "",
    ys.tongguan_wuxing.length > 0 ? `通关五行：${ys.tongguan_wuxing.join("、")}` : "",
    `解析：${ys.desc}`,
  ].filter(Boolean).join("\n");

  // ── 旺衰 ──
  const strengthText = [
    `身强身弱：${chart.strength.strength_type}`,
    `评分：${chart.strength.final_score}（帮扶${chart.strength.bangfu_total} / 克泄耗${chart.strength.kexiehao_total}）`,
    `描述：${chart.strength.strength_desc}`,
  ].join("\n");

  // ── 用户信息 ──
  const genderText = profile?.gender === "male" ? "男" : profile?.gender === "female" ? "女" : "未提供";
  const birthPlaceText = profile?.birthPlace ?? "未提供";
  const calendarText = profile?.calendarType === "lunar" ? "农历" : "公历";

  const focusLabel = userQuestion ? `${focus} - ${userQuestion}` : focus;
  const systemPrompt = `${SYSTEM_BASE}\n\n本次重点聚焦【${focusLabel}】维度，在第四部分四大核心分项解读中请围绕此维度展开，其他维度适当精简。`;

  const nicknameText = profile?.nickname?.trim() || "未提供";
  const birthDateTimeText = `${profile?.birthDate ?? "未提供"} ${profile?.birthTime ?? ""}`.trim();

  const userPromptLines = [
    "===== 用户出生信息（供第一部分「用户名 / 出生年月日」使用）=====",
    `用户名：${nicknameText}`,
    `出生年月日（${calendarText}）：${birthDateTimeText}`,
    `性别：${genderText}`,
    `出生地：${birthPlaceText}`,
    `历法：${calendarText}`,
    `真太阳时校正：${timeCorrText}`,
    "",
    "===== 四柱八字 =====",
    pillarDetailsText,
    `完整八字：${pd.full_pillar}`,
    "",
    "===== 五行总览（引擎，解读第二部分须与此一致）=====",
    `五行个数（地支藏干加权）：${fiveText}`,
    `五行能量分（由高到低）：${wuxingEnergyRank}`,
    `五行强弱等级：${wuxingStrengthText}`,
    `五行占比：${wuxingProportionText}`,
    `五行特征摘要：${chart.wuxingStats.wuxing_feature}`,
    wuxingMissing.length > 0
      ? `五行缺失（个数为0的五行）：${wuxingMissing.join("、")}`
      : "五行缺失：无（五种五行在加权计数中均大于0，可写「五行齐全」）",
    "",
    "===== 日主与命格 =====",
    `日主：${chart.dayMaster}`,
    strengthText,
    `格局：${chart.yongShen.gejuType}（强度 ${chart.yongShen.strength}/100）`,
    `用神理由：${chart.yongShen.reason}`,
    "",
    "===== 喜用神完整 =====",
    yongShenFullText,
    "",
    "===== 十神 =====",
    tenGodsCountText,
    tenGodsDetailText,
    "",
    "===== 刑冲合害 =====",
    xchhText,
    "",
    "===== 神煞 =====",
    ji ? `吉神：${ji}` : "",
    zhong ? `中性神煞：${zhong}` : "",
    xiong ? `需注意：${xiong}` : "",
    "",
    "===== 大运 =====",
    `大运 8 步：${dayunText}`,
    `当前大运：${currentDayunText}`,
    "",
    "===== 近两年流年（仅今年及往后，第七部分禁止写往年）=====",
    liunianForwardText || "（无数据）",
    "",
    "===== 六维标签（AI辅助参考）=====",
    labelsText,
    "",
    `请严格按 10 个 BAZI_SLOT 槽位输出（禁止自造章节标题），重点聚焦【${focusLabel}】。`,
  ].filter((l) => l.length > 0);

  return {
    systemPrompt,
    userPrompt: userPromptLines.join("\n"),
  };
}

// 保留旧的类型导出兼容
void TRIGRAM_WUXING;