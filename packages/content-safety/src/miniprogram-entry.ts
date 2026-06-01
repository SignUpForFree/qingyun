import { createContentSafetyChecker } from "./checker";
import { DEFAULT_HARD_BLOCK, DEFAULT_SOFT_FLAG } from "./default-wordlists";

const checker = createContentSafetyChecker({
  hardKeywords: DEFAULT_HARD_BLOCK,
  softKeywords: DEFAULT_SOFT_FLAG,
});

export function classifyInput(text: string) {
  return checker.classifyInput(text);
}

export function classifyOutput(text: string) {
  return checker.classifyOutput(text);
}

export { CONTENT_BLOCKED_CODE, CONTENT_SOFT_FLAG_CODE } from "./types";
