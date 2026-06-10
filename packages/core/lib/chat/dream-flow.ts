import type { DisplayMessage } from "@/app/chat/_components/MessageBubble";
import { resolveModuleIntentFromText } from "@/lib/chat/module-intent";

const DREAM_ENTRY_RE = /^我要\s*(AI)?\s*解梦/i;

export function parseMessageUi(metadata: string | null | undefined): string | undefined {
  if (!metadata) return undefined;
  try {
    return (JSON.parse(metadata) as { ui?: string }).ui;
  } catch {
    return undefined;
  }
}

/**
 * 解梦引导卡已出现后，用户直接在底部输入框描述梦境 → 走 /api/divination/dream fast，
 * 避免再次 /api/chat 只回闲聊或重复 dream_choice 卡。
 */
export function shouldSendDreamFastSubAction(
  messages: DisplayMessage[],
  text: string,
  dreamFastWaiting: boolean,
): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  if (DREAM_ENTRY_RE.test(trimmed)) return false;
  // 用户显式切换模块（如「我要抽灵签」）→ 走 /api/chat，勿劫持为解梦 fast
  const otherModule = resolveModuleIntentFromText(trimmed);
  if (otherModule && otherModule !== "dream") return false;

  if (dreamFastWaiting) return true;

  const lastAsst = [...messages].reverse().find((m) => m.role === "assistant");
  if (!lastAsst) return false;

  const ui = parseMessageUi(lastAsst.metadata);
  if (ui === "dream_choice") return true;
  if (ui === "text") {
    if (lastAsst.metadata) {
      try {
        if ((JSON.parse(lastAsst.metadata) as { dreamAwaitingInput?: boolean }).dreamAwaitingInput) {
          return true;
        }
      } catch {
        /* ignore */
      }
    }
    if (lastAsst.content?.includes("请描述你的梦境内容")) return true;
  }

  return false;
}
