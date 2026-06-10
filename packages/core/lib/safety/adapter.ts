import fs from "node:fs";
import path from "node:path";
import {
  createContentSafetyFromWordlists,
  type ContentSafetyChecker,
} from "@qingyun/content-safety";

let cached: ContentSafetyChecker | null = null;

function wordlistDir(): string {
  const fromEnv = process.env.SAFETY_WORDLIST_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  // 词库随 lib 迁入 packages/core；兼容旧布局做候选回退（standalone 可用
  // SAFETY_WORDLIST_DIR 显式指定）。
  const candidates = [
    path.join(process.cwd(), "packages/core/lib/safety/wordlists"),
    path.join(process.cwd(), "lib/safety/wordlists"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "manifest.json"))) return dir;
  }
  return candidates[0];
}

function readWordlistFile(name: string): string {
  const filePath = path.join(wordlistDir(), name);
  return fs.readFileSync(filePath, "utf8");
}

export function getSafetyChecker(): ContentSafetyChecker {
  if (cached) return cached;
  const enabled = process.env.SAFETY_ENABLED !== "0";
  cached = createContentSafetyFromWordlists({
    hard: readWordlistFile("hard-block.txt"),
    soft: readWordlistFile("soft-flag.txt"),
    output: readWordlistFile("output-block.txt"),
    enabled,
  });
  return cached;
}

/** 测试专用：重置单例 */
export function resetSafetyCheckerForTest(): void {
  cached = null;
}

export function createSafetyCheckerFromStrings(wordlists: {
  hard: string;
  soft: string;
  output?: string;
  enabled?: boolean;
}): ContentSafetyChecker {
  return createContentSafetyFromWordlists(wordlists);
}
