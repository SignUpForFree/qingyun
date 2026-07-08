"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AppHeader } from "@/components/layout";
import { GlassCard } from "@/components/su";
import { Button } from "@/components/ui/button";
import { PageData } from "@/components/data/PageData";
import { logoutFromApp } from "@/lib/auth/logout-client";
import { AccountActions } from "./_AccountActions";

/**
 * /me/settings — 杂项设置（前后端拆分：客户端 fetch 脱敏手机号）
 *
 * 含手机绑定 / 隐私政策 / 用户协议 / 退出登录。
 */
export default function SettingsPage() {
  return (
    <>
      <AppHeader
        title="设置"
        left={
          <Link
            href="/me"
            className="text-[20px] text-[var(--color-ink-mist)] hover:text-[var(--color-ink-plum)]"
            aria-label="返回我的"
          >
            ←
          </Link>
        }
      />
      <div className="flex flex-1 flex-col gap-3 p-4 pb-safe-bottom">
        <PageData<{ phone: string | null }>
          path="/api/me/phone"
          loadingFallback={<PhoneRow phone={null} />}
          render={({ phone }) => <PhoneRow phone={phone} />}
        />
        <NavList />
        <AccountActions />
        <LogoutBlock />
      </div>
    </>
  );
}

function PhoneRow({ phone }: { phone: string | null }) {
  return (
    <Link
      href="/me/phone"
      className="block transition active:scale-[0.99]"
      data-testid="settings-phone-row"
    >
      <GlassCard className="flex h-12 items-center gap-3 px-4">
        <span className="flex-1 font-[family-name:var(--font-serif)] text-[14px] tracking-ritual text-[var(--color-ink-plum)]">
          手机号
        </span>
        {phone ? (
          <span className="text-[12px] text-[var(--color-ink-mist)]">{phone}</span>
        ) : (
          <span className="text-[12px] text-[var(--color-ink-fade)]">未绑定</span>
        )}
        <ChevronRight className="h-4 w-4 text-[var(--color-ink-fade)]" />
      </GlassCard>
    </Link>
  );
}

interface NavItem {
  label: string;
  href: string;
}

const NAV: ReadonlyArray<NavItem> = [
  { label: "隐私政策", href: "/legal/privacy" },
  { label: "用户协议", href: "/legal/terms" },
];

function NavList() {
  return (
    <GlassCard className="overflow-hidden p-0" data-testid="settings-nav-list">
      {NAV.map((item, idx) => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex h-12 items-center gap-3 px-4 transition-colors hover:bg-[var(--color-accent-lavender)]/10 ${
            idx > 0 ? "border-t border-[var(--color-accent-lavender)]/20" : ""
          }`}
        >
          <span className="flex-1 font-[family-name:var(--font-serif)] text-[14px] tracking-ritual text-[var(--color-ink-plum)]">
            {item.label}
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--color-ink-fade)]" />
        </Link>
      ))}
    </GlassCard>
  );
}

function LogoutBlock() {
  return (
    <Button
      type="button"
      variant="outline"
      className="mt-2 h-11 w-full text-sm text-[var(--color-ink-mist)]"
      onClick={() => void logoutFromApp()}
    >
      退出登录
    </Button>
  );
}
