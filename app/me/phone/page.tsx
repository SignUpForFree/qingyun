"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { AppHeader } from "@/components/layout";
import { Sparkle, WatercolorDot } from "@/components/su";
import { PhoneBindCard } from "@/components/profile/PhoneBindCard";
import { PageData } from "@/components/data/PageData";

/**
 * /me/phone — 手机号绑定 / 换绑（前后端拆分：客户端 fetch 当前脱敏号码）
 *
 * dev 模式 OTP 走 console.info，线上接 SMS 网关。
 */
export default function MePhonePage() {
  return (
    <>
      <AppHeader
        left={
          <Link
            href="/me"
            aria-label="返回"
            className="flex h-8 w-8 items-center justify-center text-[var(--color-ink-mist)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
        }
        title={
          <span className="flex items-center gap-1.5 font-[family-name:var(--font-serif)] text-[14px] tracking-ritual2 text-[var(--color-ink-plum)]">
            手 机 绑 定 <Sparkle size={9} variant="asterisk" />
          </span>
        }
      />
      <div className="relative flex flex-1 flex-col overflow-hidden p-4 pb-safe-bottom">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <WatercolorDot color="lavender" size={140} className="absolute left-[8%] top-[10%]" />
          <WatercolorDot color="pink" size={120} className="absolute right-[10%] top-[20%]" />
          <WatercolorDot color="blue" size={140} className="absolute bottom-[20%] left-[35%]" />
        </div>
        <div className="relative z-10 mx-auto mt-4 w-full max-w-md">
          <PageData<{ phone: string | null }>
            path="/api/me/phone"
            render={({ phone }) => <PhoneBindCard currentPhone={phone} />}
          />
        </div>
      </div>
    </>
  );
}
