import { registerJob, startCron } from "@/lib/cron";
import { dailyFortunePushTask } from "@/lib/cron/jobs/daily-fortune-push";
import { dailySummaryTask } from "@/lib/cron/jobs/daily-summary";
import { registerMemoryJobs } from "@/lib/memory/jobs";

/**
 * 拆分后 cron 收口到独立后端（api 容器 CRON_ENABLED=1，web 容器 =0）。
 *
 * 背景：单体时 cron 挂在 Next 的 instrumentation.ts register() 里启动。拆分成
 * web(Next) + api(Hono) 后，web 被设为 CRON_ENABLED=0（strict_nodb，不碰 DB/cron），
 * 而 api 才是 CRON_ENABLED=1 的 DB 独占方——但 Hono 没有 instrumentation 钩子，
 * 之前从没调 startCron，导致拆分后**所有 cron（运势推送/日报 + 记忆 L1/L2/L3 补漏）
 * 一个都没在跑**。这里在 api 启动时补上注册 + 调度。
 *
 * 与 instrumentation.ts 保持同一份 job 清单；startCron 内部按 CRON_ENABLED 决定是否
 * 真调度（web 即便也注册了也会因 =0 不调度，故不会双跑）。
 */
export function registerAndStartCron(): void {
  try {
    registerJob({ name: "daily-fortune-push", expr: "30 7 * * *", task: dailyFortunePushTask });
    registerJob({ name: "daily-summary", expr: "15 0 * * *", task: dailySummaryTask });
    // 四层记忆定时补漏（l3-optimize 周一 / l2-backfill 周一 / l1-distill 每月1日）
    registerMemoryJobs();
  } catch (e) {
    // already registered（HMR/重复调用）→ 忽略
    if (process.env.NODE_ENV !== "production") {
      console.info("[qingyun-api] cron register skipped:", (e as Error).message);
    }
  }
  startCron();
}
