"use client";

import { useSearchParams } from "next/navigation";
import { ChatWindow } from "./_components/ChatWindow";
import { PageData } from "@/components/data/PageData";
import type { ChatEntryResponse } from "@/lib/chat/entry";
import type { ModuleIntent } from "@/lib/chat/module-intent";

/**
 * /chat 路由（前后端拆分：客户端 fetch /api/chat/entry，web 不直读 DB）
 *
 * - /chat                     → 续最近会话或新对话（不自动开场）
 * - /chat?intent=divination   → 续最近会话 + 在同会话内 auto-send 开场触发功能
 * - /chat?t=xxx               → 强制新对话（历史抽屉）
 * - /chat?cid=xxx             → 指定会话
 * - /chat?initial=xxx         → 自定义首条 auto-send
 */
const VALID_INTENTS = new Set<ModuleIntent>(["divination", "dream", "bazi", "meihua"]);

export default function ChatPage() {
  const sp = useSearchParams();
  const cid = sp.get("cid") && sp.get("cid")!.length > 0 ? sp.get("cid") : null;
  const initial = sp.get("initial") ?? undefined;
  const rawIntent = sp.get("intent");
  const intent =
    rawIntent && VALID_INTENTS.has(rawIntent as ModuleIntent)
      ? (rawIntent as ModuleIntent)
      : null;
  const forceNew = Boolean(sp.get("t"));
  const openHistory = sp.get("open") === "history";
  const prefillRaw = sp.get("prefill");
  const prefill = prefillRaw && prefillRaw.length > 0 ? prefillRaw : undefined;

  /** 首页四卡：续历史后在同一会话里触发开场（底栏 /chat 无 intent 则不触发） */
  const openingIntent =
    intent && !initial && !prefill && !forceNew ? intent : null;

  const isDev = process.env.NODE_ENV !== "production";

  const params = new URLSearchParams();
  if (cid) params.set("cid", cid);
  if (forceNew) params.set("t", "1");
  const qs = params.toString();
  const path = `/api/chat/entry${qs ? `?${qs}` : ""}`;

  return (
    <PageData<ChatEntryResponse>
      path={path}
      render={(entry) => (
        <ChatWindow
          key={`${entry.conversationId ?? "new"}:${openingIntent ?? ""}`}
          conversationId={entry.conversationId}
          initialMessages={entry.messages}
          autoSendText={initial}
          openingIntent={openingIntent}
          openHistoryOnMount={openHistory}
          prefillText={prefill}
          userAvatarUrl={entry.userAvatarUrl}
          userNickname={entry.userNickname}
          needsDevBootstrap={isDev}
        />
      )}
    />
  );
}
