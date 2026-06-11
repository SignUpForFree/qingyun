"use client";

import Link from "next/link";
import { AppHeader } from "@/components/layout";
import {
  ProfileCardList,
  type ProfileCardItem,
} from "@/components/profile/ProfileCardList";
import { PageData } from "@/components/data/PageData";
import type { Profile } from "@/lib/db/schema";

/**
 * 档案列表页通用客户端壳（前后端拆分：客户端 fetch /api/me/profiles）。
 * /profile 与 /me/profiles 同 UI 同 API，仅返回入口 + routeBase 不同。
 */
export function ProfilesListPage({
  backHref,
  routeBase,
}: {
  backHref: string;
  routeBase?: string;
}) {
  return (
    <PageData<{ data: Profile[] }>
      path="/api/me/profiles"
      render={({ data }) => {
        const items: ProfileCardItem[] = data.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          gender: p.gender,
          birth_date: p.birth_date,
          birth_time: p.birth_time,
          birth_calendar: p.birth_calendar,
          birth_place: p.birth_place,
          is_default: p.is_default,
          avatar_url: p.avatar_url,
        }));
        return (
          <>
            <AppHeader
              title="档案信息"
              left={
                <Link
                  href={backHref}
                  aria-label="返回"
                  className="text-[20px] text-[var(--color-ink-mist)] hover:text-[var(--color-ink-plum)]"
                >
                  ←
                </Link>
              }
            />
            <div className="flex flex-1 flex-col p-4 pb-safe-bottom">
              <ProfileCardList profiles={items} routeBase={routeBase} />
            </div>
          </>
        );
      }}
    />
  );
}
