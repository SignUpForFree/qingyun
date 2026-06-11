import { ProfilesListPage } from "@/components/profile/ProfilesListPage";

/**
 * /profile — 首页入口的独立档案列表（与 /me/profiles 同 UI、同 API）
 */
export default function HomeProfilesPage() {
  return <ProfilesListPage backHref="/" routeBase="/profile" />;
}
