"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { AppHeader } from "@/components/layout";
import { GlassCard, WatercolorDot } from "@/components/su";
import { DimensionBars7Vertical } from "@/components/fortune/DimensionBars7Vertical";
import { AttributesGrid8 } from "@/components/fortune/AttributesGrid8";
import { FortuneReadingsBlock } from "@/components/fortune/FortuneReadingsBlock";
import { DeepAskButton } from "@/components/fortune/DeepAskButton";
import { ReadingAutoRegen } from "@/components/fortune/ReadingAutoRegen";
import { FortuneScopeNav, FortuneScopeNavFallback } from "./_FortuneScopeNav";
import { PageData } from "@/components/data/PageData";
import { parseFortuneScope } from "@/lib/fortune/fortune-scope";
import type { FortuneDetailResponse } from "@/lib/fortune/handlers/detail";

/**
 * /fortune/[date] — 运势详情（前后端拆分：客户端 fetch，web 不直读 DB）
 *   ← 运势详情 / 头像+昵称+日周月切换 / 7 天 strip / 大字分数 / 7 维垂直柱 /
 *   narrative / 8 lucky / 顶级深入追问 / 福小运解读 + 7 块（每块独立追问）
 */
export default function FortuneDetailPage() {
  const params = useParams<{ date: string }>();
  const router = useRouter();
  const scopeParam = useSearchParams().get("scope") ?? undefined;
  const date = params.date;

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  React.useEffect(() => {
    if (!validDate) router.replace("/");
  }, [validDate, router]);

  if (!validDate) return null;

  const scope = parseFortuneScope(scopeParam);
  const path = `/api/fortune/detail?date=${date}${
    scope === "day" ? "" : `&scope=${scope}`
  }`;

  return (
    <PageData<FortuneDetailResponse>
      path={path}
      redirectOnStatus={{ 404: "/onboarding" }}
      render={(fortune) => (
        <>
          <AppHeader
            title="运势详情"
            left={
              <Link
                href="/"
                className="text-[20px] text-[var(--color-ink-mist)] hover:text-[var(--color-ink-plum)]"
                aria-label="返回首页"
              >
                ←
              </Link>
            }
          />
          <div className="relative flex flex-1 flex-col gap-4 p-4 pb-safe-bottom">
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
              <WatercolorDot color="lavender" size={140} className="absolute left-[8%] top-[8%]" />
              <WatercolorDot color="pink" size={120} className="absolute right-[10%] top-[16%]" />
            </div>

            <ProfileRow nickname={fortune.nickname} avatarUrl={fortune.avatarUrl} />

            <React.Suspense fallback={<FortuneScopeNavFallback />}>
              <FortuneScopeNav date={date} />
            </React.Suspense>

            <GlassCard className="space-y-4 p-5" data-testid="fortune-detail-summary">
              {fortune.periodHint && (
                <p className="text-center text-[11px] leading-relaxed text-[var(--color-ink-fade)]">
                  {fortune.periodHint}
                </p>
              )}
              <div className="text-center">
                <p className="font-[family-name:var(--font-serif)] text-[14px] tracking-ritual2 text-[var(--color-ink-fade)]">
                  {fortune.scope === "day" ? "福 小 运 分 数" : fortune.scope === "week" ? "本 周 均 分" : "本 月 均 分"}{" "}
                  <span className="num-mono ml-1 text-[22px] font-semibold text-[var(--color-ink-plum)]">
                    {fortune.overall}
                  </span>
                  <span className="ml-0.5 text-[12px] text-[var(--color-ink-mist)]">分</span>
                </p>
              </div>

              <DimensionBars7Vertical scores={fortune.scores} barHeight={64} barWidthClass="w-3" />

              {fortune.oneLiner && (
                <p className="px-1 text-center font-[family-name:var(--font-serif)] text-[13.5px] leading-relaxed tracking-ritual text-[var(--color-ink-plum)]">
                  {fortune.oneLiner}
                </p>
              )}
            </GlassCard>

            <GlassCard className="p-5" data-testid="fortune-detail-attrs">
              <AttributesGrid8 attrs={fortune.attributes} />
            </GlassCard>

            <DeepAskButton
              prefill={
                fortune.scope === "day"
                  ? `针对今日（${date}）的整体运势深入聊聊：`
                  : fortune.scope === "week"
                    ? `针对本周运势（${fortune.periodHint ?? `锚点 ${date}`}）深入聊聊：`
                    : `针对本月运势（${fortune.periodHint ?? date}）深入聊聊：`
              }
              label="深 入 追 问 →"
            />

            <FortuneReadingsBlock
              date={date}
              scores={fortune.scores}
              reading={fortune.reading}
            />

            {/* 日 / 周 / 月 三种粒度都走 fallback → AI 升级（每个 scope 一个 endpoint） */}
            {fortune.readingRegenDate ? (
              <ReadingAutoRegen
                source={fortune.readingSource}
                date={fortune.readingRegenDate}
                scope={fortune.scope}
              />
            ) : null}
          </div>
        </>
      )}
    />
  );
}

function ProfileRow({
  nickname,
  avatarUrl,
}: {
  nickname: string;
  avatarUrl: string | null;
}) {
  return (
    <div className="flex items-center gap-3 px-1" data-testid="fortune-detail-profile-row">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatarUrl || "/images/ai-avatar.png"}
        alt={nickname}
        className="h-10 w-10 rounded-full object-cover"
      />
      <span className="font-[family-name:var(--font-serif)] text-[14px] tracking-ritual text-[var(--color-ink-plum)]">
        {nickname || "未填写昵称"}
      </span>
    </div>
  );
}
