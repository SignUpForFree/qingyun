import { WordsSearchEngine, createWordsSearch } from "./engine/words-search";
import { normalizeForSafety } from "./normalize";
import {
  CONTENT_BLOCKED_CODE,
  CONTENT_SOFT_FLAG_CODE,
  DEFAULT_HARD_MESSAGE,
  DEFAULT_SOFT_MESSAGE,
  type ContentSafetyConfig,
  type SafetyResult,
} from "./types";

export class ContentSafetyChecker {
  private enabled: boolean;
  private hardEngine: WordsSearchEngine;
  private softEngine: WordsSearchEngine;
  private outputEngine: WordsSearchEngine;
  private hardMessage: string;
  private softMessage: string;

  constructor(config: ContentSafetyConfig) {
    this.enabled = config.enabled !== false;
    this.hardEngine = createWordsSearch(config.hardKeywords);
    this.softEngine = createWordsSearch(config.softKeywords);
    const outputKw =
      config.outputKeywords && config.outputKeywords.length > 0
        ? [...new Set([...config.hardKeywords, ...config.outputKeywords])]
        : config.hardKeywords;
    this.outputEngine = createWordsSearch(outputKw);
    this.hardMessage = config.hardMessage ?? DEFAULT_HARD_MESSAGE;
    this.softMessage = config.softMessage ?? DEFAULT_SOFT_MESSAGE;
  }

  classifyInput(text: string): SafetyResult {
    if (!this.enabled) return { level: "ok", matched: [], message: "" };
    const t = text.trim();
    if (!t) return { level: "ok", matched: [], message: "" };

    const normalized = normalizeForSafety(t);
    const hard = this.collectMatches(this.hardEngine, normalized, t);
    if (hard.length > 0) {
      return {
        level: "hard",
        matched: hard,
        message: this.hardMessage,
        code: CONTENT_BLOCKED_CODE,
      };
    }

    const soft = this.collectMatches(this.softEngine, normalized, t);
    if (soft.length > 0) {
      return {
        level: "soft",
        matched: soft,
        message: this.softMessage,
        code: CONTENT_SOFT_FLAG_CODE,
      };
    }

    return { level: "ok", matched: [], message: "" };
  }

  classifyOutput(text: string): SafetyResult {
    if (!this.enabled) return { level: "ok", matched: [], message: "" };
    const t = text.trim();
    if (!t) return { level: "ok", matched: [], message: "" };

    const normalized = normalizeForSafety(t);
    const hard = this.collectMatches(this.outputEngine, normalized, t);
    if (hard.length > 0) {
      return {
        level: "hard",
        matched: hard,
        message: this.hardMessage,
        code: CONTENT_BLOCKED_CODE,
      };
    }

    return { level: "ok", matched: [], message: "" };
  }

  private collectMatches(
    engine: WordsSearchEngine,
    normalized: string,
    original: string,
  ): string[] {
    const fromNorm = engine.findAll(normalized).map((m) => m.Keyword);
    const fromOrig = engine.findAll(original).map((m) => m.Keyword);
    return [...new Set([...fromNorm, ...fromOrig])];
  }
}

export function createContentSafetyChecker(
  config: ContentSafetyConfig,
): ContentSafetyChecker {
  return new ContentSafetyChecker(config);
}

export function parseWordlistText(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

export function createContentSafetyFromWordlists(wordlists: {
  hard: string;
  soft: string;
  output?: string;
  enabled?: boolean;
}): ContentSafetyChecker {
  const hardKeywords = parseWordlistText(wordlists.hard);
  const softKeywords = parseWordlistText(wordlists.soft);
  const outputKeywords = wordlists.output ? parseWordlistText(wordlists.output) : [];
  return createContentSafetyChecker({
    enabled: wordlists.enabled,
    hardKeywords,
    softKeywords,
    outputKeywords,
  });
}
