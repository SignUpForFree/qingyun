export type SafetyLevel = "ok" | "soft" | "hard";

export type SafetyCode = "CONTENT_BLOCKED" | "CONTENT_SOFT_FLAG";

export interface SafetyResult {
  level: SafetyLevel;
  matched: string[];
  message: string;
  code?: SafetyCode;
}

export interface SafetyRetractScope {
  scope: "user_turn" | "assistant_turn";
}

export interface ContentSafetyConfig {
  enabled?: boolean;
  hardKeywords: string[];
  softKeywords: string[];
  outputKeywords?: string[];
  hardMessage?: string;
  softMessage?: string;
}

export const DEFAULT_HARD_MESSAGE =
  "这个话题暂时聊不了。如有困扰可以换个角度问问。";

export const DEFAULT_SOFT_MESSAGE =
  "如果你正经历低谷，请记得：北京心理援助热线 010-82951332，或 24 小时希望热线 400-161-9995。我也愿意陪你聊聊，但这些专业资源能帮你更多。";

export const CONTENT_BLOCKED_CODE = "CONTENT_BLOCKED" as const;
export const CONTENT_SOFT_FLAG_CODE = "CONTENT_SOFT_FLAG" as const;
