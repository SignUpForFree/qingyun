"use client";

import { Copy } from "lucide-react";
import { useCallback, useState } from "react";
import { copyTextToClipboard } from "@/lib/clipboard/copy-text";
import { cn } from "@/lib/utils";

const TIP_MS = 2000;

export interface CopyTextButtonProps {
  text: string;
  /** 与气泡对齐：居中 / 左 / 右 */
  align?: "start" | "end" | "center";
  className?: string;
}

/**
 * 消息/解读正文下方的复制图标按钮；成功时旁侧显示「复制成功」2 秒
 */
export function CopyTextButton({ text, align = "start", className }: CopyTextButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const handleCopy = useCallback(async () => {
    const ok = await copyTextToClipboard(text);
    setStatus(ok ? "copied" : "failed");
    window.setTimeout(() => setStatus("idle"), TIP_MS);
  }, [text]);

  if (!text.trim()) return null;

  const ariaLabel =
    status === "copied"
      ? "复制成功"
      : status === "failed"
        ? "复制失败，请重试"
        : "复制";

  const tipText =
    status === "copied" ? "复制成功" : status === "failed" ? "复制失败" : null;

  return (
    <div
      className={cn(
        "flex w-full",
        align === "end"
          ? "justify-end"
          : align === "center"
            ? "justify-center"
            : "justify-start",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-center gap-1.5",
          align === "end" && "flex-row-reverse",
        )}
      >
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={cn(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors",
            "text-[var(--color-ink-fade)] hover:bg-white/55 hover:text-[var(--color-accent-plum)]",
            "active:scale-95",
            status === "copied" && "text-[var(--color-accent-plum)]",
            status === "failed" && "text-[var(--color-wuxing-fire)]",
          )}
          data-testid="copy-text-button"
          aria-label={ariaLabel}
          title={ariaLabel}
        >
          <Copy className="size-3.5 stroke-[2]" aria-hidden />
        </button>
        {tipText ? (
          <span
            role="status"
            aria-live="polite"
            data-testid="copy-tip"
            className={cn(
              "text-[11px] tracking-ritual2 transition-opacity",
              status === "copied"
                ? "text-[var(--color-accent-plum)]"
                : "text-[var(--color-wuxing-fire)]",
            )}
          >
            {tipText}
          </span>
        ) : null}
      </div>
    </div>
  );
}
