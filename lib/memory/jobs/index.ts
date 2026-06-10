import "server-only";
import { registerJob } from "@/lib/cron";
import { memoryL2BackfillTask } from "./l2-backfill";
import { memoryL1DistillTask } from "./l1-distill";
import { memoryL3OptimizeTask } from "./l3-optimize";

/**
 * 注册 3 个记忆定时补漏 job（需求文档 §四.3）。
 * 由 instrumentation.ts register() 调用；HMR 重复注册由调用方 try/catch 吞掉。
 *
 *   memory-l3-optimize  每周一 02:00  去重 + 向量补偿
 *   memory-l2-backfill  每周一 02:30  重大事件补漏归档
 *   memory-l1-distill   每月 1 号 03:00  稳定特质人格沉淀
 */
export function registerMemoryJobs(): void {
  registerJob({ name: "memory-l3-optimize", expr: "0 2 * * 1", task: memoryL3OptimizeTask });
  registerJob({ name: "memory-l2-backfill", expr: "30 2 * * 1", task: memoryL2BackfillTask });
  registerJob({ name: "memory-l1-distill", expr: "0 3 1 * *", task: memoryL1DistillTask });
}
