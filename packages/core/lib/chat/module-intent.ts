import { classifyByKeyword } from "@/lib/ai/intent";
import type { Intent } from "@/types/domain";

/** 首页四类功能入口对应的 intent（与通用闲聊 chat 区分） */
export const MODULE_INTENTS = [
  "divination",
  "dream",
  "bazi",
  "meihua",
] as const;

export type ModuleIntent = (typeof MODULE_INTENTS)[number];

export const INTENT_AUTO_TEXT: Record<ModuleIntent, string> = {
  divination: "我要抽灵签",
  dream: "我要解梦",
  bazi: "我要八字解读",
  meihua: "我要测算",
};

export function isModuleIntent(intent: Intent): intent is ModuleIntent {
  return (MODULE_INTENTS as readonly string[]).includes(intent);
}

/** 用户输入是否为某一模块的显式入口话术（关键词强信号） */
export function resolveModuleIntentFromText(text: string): ModuleIntent | null {
  const kw = classifyByKeyword(text.trim());
  if (kw.matched !== null && isModuleIntent(kw.intent)) return kw.intent;
  return null;
}
