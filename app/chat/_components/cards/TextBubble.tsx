import { CopyTextButton } from "@/components/chat/CopyTextButton";
import { MeihuaReadingMarkdown } from "@/components/divination/MeihuaReadingMarkdown";
import { cn } from "@/lib/utils";
import { Sparkle } from "@/components/su";
import type { DisplayMessage } from "../MessageBubble";

/** 消息列表左右留白（约每侧 12px，输出卡约 300px 宽 @ ~324px 视口） */
export const CHAT_LIST_INLINE_PADDING = "px-3";

/** AI 输出 / 结果卡：占满列表内容区宽度（用户气泡 max-width 同此容器） */
export const CHAT_OUTPUT_MAX_WIDTH = "w-full max-w-full";

const ASSISTANT_MARKDOWN_CLASS =
  "text-left [&_[data-testid=markdown-table]]:mx-auto [&_[data-testid=markdown-table]]:max-w-full";

interface TextBubbleProps {
  message: DisplayMessage;
  streaming?: boolean;
  isUser: boolean;
  className?: string;
  userAvatarUrl?: string | null;
  userNickname?: string;
}

/**
 * 纯文本气泡
 *
 * - user：原玫瑰渐变、右对齐、宽度随内容（上限同输出气泡）
 * - assistant：气泡整体居中加宽，正文左对齐
 */
export function TextBubble({
  message,
  streaming,
  isUser,
  className,
  userAvatarUrl,
  userNickname,
}: TextBubbleProps) {
  if (isUser) {
    return (
      <div className={cn("flex w-full justify-end", className)}>
        <div className={cn("flex gap-2 flex-row-reverse", CHAT_OUTPUT_MAX_WIDTH)}>
          <UserAvatar url={userAvatarUrl ?? null} nickname={userNickname ?? "我"} />
          <div className="flex min-w-0 max-w-full flex-col items-end gap-1">
            <div
              className={cn(
                "w-max max-w-full whitespace-pre-wrap break-words px-4 py-2.5 text-left text-sm leading-relaxed",
                "font-[family-name:var(--font-serif)] text-[var(--color-ink-plum)]",
                "rounded-[18px] rounded-br-[4px] bg-gradient-to-br from-[#F0B8C8]/40 to-[#C9A1D9]/40 shadow-pill",
              )}
            >
              {message.content}
            </div>
            <CopyTextButton text={message.content} align="end" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex w-full justify-center", className)}>
      <div className={cn("flex w-full flex-col items-stretch gap-1", CHAT_OUTPUT_MAX_WIDTH)}>
        <AssistantAvatar />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <div
            className={cn(
              "w-full whitespace-pre-wrap break-words px-3 py-2.5 text-left text-sm leading-relaxed",
              "font-[family-name:var(--font-serif)] text-[var(--color-ink-plum)]",
              "glass hairline rounded-[18px] rounded-bl-[4px]",
            )}
          >
            <MeihuaReadingMarkdown
              text={message.content}
              className={ASSISTANT_MARKDOWN_CLASS}
            />
            {streaming && (
              <span
                aria-hidden
                className={cn(
                  "ml-1 inline-flex h-3.5 w-3.5 translate-y-[1px] items-center justify-center align-middle",
                  "animate-pulse text-[13px] leading-none text-[var(--color-accent-lavender)]",
                )}
              >
                ✦
              </span>
            )}
          </div>
          <CopyTextButton text={message.content} align="start" />
        </div>
      </div>
    </div>
  );
}

function UserAvatar({ url, nickname }: { url: string | null; nickname: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={url || "/images/ai-avatar.png"}
      alt={nickname}
      className="mt-1 h-7 w-7 shrink-0 rounded-full object-cover"
    />
  );
}

function AssistantAvatar() {
  return (
    <div
      aria-hidden
      className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#E8E4FF] to-[#FFE8F0]"
    >
      <Sparkle size={10} variant="diamond" />
    </div>
  );
}

/** 结果卡 / 流式解读：整体居中，宽度与输出文本气泡一致 */
export function CardWrap({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full justify-center", className)}>
      <div className={CHAT_OUTPUT_MAX_WIDTH}>{children}</div>
    </div>
  );
}

export { ASSISTANT_MARKDOWN_CLASS };
