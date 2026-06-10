/**
 * 八字对比脚本：本地 buildChartV2 vs 卜易居
 *
 * 随机生成 100 个公历出生时间 → 本地排盘 + 爬卜易居 → 对比四柱/十神 → 保存结果
 *
 * 用法：npx tsx scripts/compare-bazi.ts
 */
import { buildChartV2 } from "../packages/core/lib/bazi/chart";
import type { BaziChartV2 } from "../packages/core/lib/bazi/chart";
import type { BuildChartInput } from "../types/domain";
import type { Stem, Branch } from "../packages/core/lib/bazi/stems-branches";
import { toSolarTrueTime } from "../packages/core/lib/bazi/solar-time";

// ─── 配置 ───
const COUNT = 100;
const DELAY_MS = 3000; // 限速：每次请求间隔 3s（上次 1.5s 触发反爬）
const LONGITUDE = 116.4; // 北京经度
const OUTPUT_PATH = "scripts/bazi-compare-result.json";

// ─── 随机八字生成 ───
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomBirthTime(): { year: number; month: number; day: number; hour: number; gender: "male" | "female" } {
  const year = randomInt(1960, 2005);
  const month = randomInt(1, 12);
  const maxDay = new Date(year, month, 0).getDate();
  const day = randomInt(1, maxDay);
  const hour = randomInt(0, 23);
  const gender: "male" | "female" = Math.random() < 0.5 ? "male" : "female";
  return { year, month, day, hour, gender };
}

// ─── 真太阳时转换 ───
function toTrueSolar(birth: ReturnType<typeof randomBirthTime>): {
  year: number; month: number; day: number; hour: number;
} {
  const beijingTime = new Date(birth.year, birth.month - 1, birth.day, birth.hour, 0, 0);
  const trueTime = toSolarTrueTime(beijingTime, LONGITUDE);
  return {
    year: trueTime.getFullYear(),
    month: trueTime.getMonth() + 1,
    day: trueTime.getDate(),
    hour: trueTime.getHours(),
  };
}

// ─── 本地排盘 ───
function localChart(birth: ReturnType<typeof randomBirthTime>): BaziChartV2 {
  const input: BuildChartInput = {
    birthTime: new Date(birth.year, birth.month - 1, birth.day, birth.hour, 0, 0),
    longitude: LONGITUDE,
    latitude: 39.9,
    gender: birth.gender,
    calendarType: "solar",
  };
  return buildChartV2(input);
}

// ─── 卜易居爬取 ───
interface BuyijuResult {
  pillars: { year: string; month: string; day: string; hour: string } | null;
  tianGanTenGod: string[] | null;
  diZhiTenGod: string[] | null;
  wuxing: string[] | null;
  raw: string;
  error?: string;
}

// ─── 反爬 UA 池 ───
const UA_POOL = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
];

function randomUA(): string {
  return UA_POOL[Math.floor(Math.random() * UA_POOL.length)]!;
}

async function fetchBuyiju(birth: ReturnType<typeof randomBirthTime>): Promise<BuyijuResult> {
  // 卜易居表单接收的是真太阳时，需先转换
  const trueSolar = toTrueSolar(birth);
  const sexStr = birth.gender === "male" ? "男" : "女";
  const url = "https://www.buyiju.com/bazi/";
  const body = `year=${trueSolar.year}&month=${trueSolar.month}&day=${trueSolar.day}&hour=${trueSolar.hour}&sex=${encodeURIComponent(sexStr)}&action=test`;

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": randomUA(),
        "Referer": "https://www.buyiju.com/bazi/",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      body,
    });
    const html = await resp.text();

    // 解析四柱
    const pillarMatch = html.match(/<strong>八字：<\/strong>(.{2,30})<\/p>/);
    if (!pillarMatch) {
      return { pillars: null, tianGanTenGod: null, diZhiTenGod: null, wuxing: null, raw: html.substring(0, 500), error: "未找到八字行" };
    }
    const pillarText = pillarMatch[1]!.trim();
    // 格式: "庚午年 壬午月 辛亥日 癸巳时"
    const pillarParts = pillarText.match(/(.{2})年\s*(.{2})月\s*(.{2})日\s*(.{2})时/);
    const pillars = pillarParts
      ? { year: pillarParts[1]!, month: pillarParts[2]!, day: pillarParts[3]!, hour: pillarParts[4]! }
      : null;

    // 解析天干十神行（第2行 tr）
    const tableMatch = html.match(/<div class="bz_tb">([\s\S]*?)<\/div>/);
    let tianGanTenGod: string[] | null = null;
    let diZhiTenGod: string[] | null = null;
    let wuxing: string[] | null = null;

    if (tableMatch) {
      const table = tableMatch[1]!;
      const trs = table.match(/<tr>[\s\S]*?<\/tr>/g) || [];
      // tr[0] = 公历, tr[1] = 天干十神, tr[2] = 乾造/坤造, tr[3] = 地支十神, tr[4] = 五行, tr[5] = 纳音
      const extractTds = (tr: string): string[] => {
        const tds = tr.match(/<td[^>]*>(.*?)<\/td>/g) || [];
        return tds.map(td => td.replace(/<[^>]+>/g, "").trim()).filter(Boolean);
      };

      if (trs[1]) tianGanTenGod = extractTds(trs[1]);
      if (trs[3]) diZhiTenGod = extractTds(trs[3]);
      if (trs[4]) wuxing = extractTds(trs[4]);
    }

    return { pillars, tianGanTenGod, diZhiTenGod, wuxing, raw: pillarText };
  } catch (e: any) {
    return { pillars: null, tianGanTenGod: null, diZhiTenGod: null, wuxing: null, raw: "", error: e.message };
  }
}

// ─── 对比 ───
function compare(
  birth: ReturnType<typeof randomBirthTime>,
  local: BaziChartV2,
  remote: BuyijuResult,
) {
  const localPillars = {
    year: `${local.pillars.year.gan}${local.pillars.year.zhi}`,
    month: `${local.pillars.month.gan}${local.pillars.month.zhi}`,
    day: `${local.pillars.day.gan}${local.pillars.day.zhi}`,
    hour: `${local.pillars.hour.gan}${local.pillars.hour.zhi}`,
  };

  const pillarMatch = remote.pillars
    ? (localPillars.year === remote.pillars.year &&
       localPillars.month === remote.pillars.month &&
       localPillars.day === remote.pillars.day &&
       localPillars.hour === remote.pillars.hour)
    : null;

  // 十神对比（天干）
  const localTenGods = [
    "日主", // 年柱天干
    local.tenGods.year as string,
    local.tenGods.month as string,
    local.tenGods.hour as string,
  ];
  let tenGodMatch: boolean | null = null;
  if (remote.tianGanTenGod && remote.tianGanTenGod.length >= 5) {
    // 卜易居天干十神: [label, 年, 月, 日主, 时] → 我们要对比 年/月/时
    const remoteYear = remote.tianGanTenGod[1] || "";
    const remoteMonth = remote.tianGanTenGod[2] || "";
    const remoteHour = remote.tianGanTenGod[4] || "";
    tenGodMatch = (
      (localTenGods[1] === remoteYear || bothSimilar(localTenGods[1], remoteYear)) &&
      (localTenGods[2] === remoteMonth || bothSimilar(localTenGods[2], remoteMonth)) &&
      (localTenGods[3] === remoteHour || bothSimilar(localTenGods[3], remoteHour))
    );
  }

  return {
    input: birth,
    local: localPillars,
    remote: remote.pillars,
    pillarMatch,
    localTenGods: { year: localTenGods[1], month: localTenGods[2], hour: localTenGods[3] },
    remoteTenGods: remote.tianGanTenGod ? {
      year: remote.tianGanTenGod[1] || "",
      month: remote.tianGanTenGod[2] || "",
      day: remote.tianGanTenGod[3] || "(日主)",
      hour: remote.tianGanTenGod[4] || "",
    } : null,
    tenGodMatch,
    remoteWuxing: remote.wuxing,
    localWuxing: local.fiveElements,
    remoteError: remote.error,
  };
}

/** 十神别名容错（如"偏财"vs"正财"不会混，但"劫财"可能叫"比肩"等） */
function bothSimilar(a: string, b: string): boolean {
  return a === b; // 严格匹配，不做模糊
}

// ─── 主流程 ───
async function main() {
  console.log(`生成 ${COUNT} 个随机八字，本地排盘 + 爬卜易居对比...\n`);

  const births = Array.from({ length: COUNT }, () => randomBirthTime());
  const results: ReturnType<typeof compare>[] = [];

  let pillarMatchCount = 0;
  let pillarFailCount = 0;
  let tenGodMatchCount = 0;
  let tenGodFailCount = 0;
  let errorCount = 0;

  for (let i = 0; i < births.length; i++) {
    const birth = births[i]!;
    const trueSolar = toTrueSolar(birth);
    const local = localChart(birth);

    const timeStr = `${birth.year}-${birth.month}-${birth.day} ${birth.hour}时`;
    const trueStr = `${trueSolar.year}-${trueSolar.month}-${trueSolar.day} ${trueSolar.hour}时`;
    process.stdout.write(`[${i + 1}/${COUNT}] 北京${timeStr} → 真太阳${trueStr} `);

    const remote = await fetchBuyiju(birth);
    const cmp = compare(birth, local, remote);
    results.push(cmp);

    if (cmp.remoteError) {
      errorCount++;
      console.log(`❌ 爬取失败: ${cmp.remoteError}`);
    } else if (cmp.pillarMatch === true) {
      pillarMatchCount++;
      if (cmp.tenGodMatch === true) {
        tenGodMatchCount++;
        console.log(`✅ 四柱一致 十神一致`);
      } else if (cmp.tenGodMatch === false) {
        tenGodFailCount++;
        console.log(`⚠️ 四柱一致 十神不同 (本地:${JSON.stringify(cmp.localTenGods)} 卜易居:${JSON.stringify(cmp.remoteTenGods)})`);
      } else {
        console.log(`✅ 四柱一致 十神未解析`);
      }
    } else if (cmp.pillarMatch === false) {
      pillarFailCount++;
      console.log(`❌ 四柱不同 (本地:${JSON.stringify(cmp.local)} 卜易居:${JSON.stringify(cmp.remote)})`);
    } else {
      console.log(`⚠️ 四柱未解析`);
    }

    // 限速
    if (i < births.length - 1) {
      await new Promise(r => setTimeout(r, DELAY_MS));
    }
  }

  // 汇总
  const summary = {
    total: COUNT,
    errors: errorCount,
    pillarMatch: pillarMatchCount,
    pillarFail: pillarFailCount,
    pillarUnparsed: COUNT - errorCount - pillarMatchCount - pillarFailCount,
    tenGodMatch: tenGodMatchCount,
    tenGodFail: tenGodFailCount,
    pillarMatchRate: `${(pillarMatchCount / (COUNT - errorCount) * 100).toFixed(1)}%`,
    tenGodMatchRate: `${(tenGodMatchCount / (pillarMatchCount || 1) * 100).toFixed(1)}%`,
  };

  console.log(`\n===== 汇总 =====`);
  console.log(JSON.stringify(summary, null, 2));

  // 保存结果
  const output = { summary, results };
  const fs = await import("fs");
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), "utf-8");
  console.log(`\n结果已保存到 ${OUTPUT_PATH}`);
}

main().catch(console.error);
