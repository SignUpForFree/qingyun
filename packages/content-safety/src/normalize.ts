/**
 * 检测前文本归一化 — 降低全角/零宽/空白绕过
 */

const FULLWIDTH_ASCII_START = 0xff01;
const FULLWIDTH_ASCII_END = 0xff5e;
const FULLWIDTH_OFFSET = 0xfee0;

export function toHalfWidth(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x3000) {
      out += " ";
    } else if (code >= FULLWIDTH_ASCII_START && code <= FULLWIDTH_ASCII_END) {
      out += String.fromCharCode(code - FULLWIDTH_OFFSET);
    } else {
      out += text[i];
    }
  }
  return out;
}

export function stripInvisible(text: string): string {
  return text.replace(/[\u200B-\u200D\uFEFF]/g, "");
}

export function stripPunctuationGaps(text: string): string {
  return text.replace(/[\s·•.\-_*,，。!！?？/\\|]+/g, "");
}

export interface NormalizeOptions {
  stripGaps?: boolean;
  lowerCaseAscii?: boolean;
}

export function normalizeForSafety(text: string, options: NormalizeOptions = {}): string {
  const { stripGaps = true, lowerCaseAscii = true } = options;
  let t = stripInvisible(text.trim());
  t = toHalfWidth(t);
  if (stripGaps) t = stripPunctuationGaps(t);
  if (lowerCaseAscii) t = t.toLowerCase();
  return t;
}
