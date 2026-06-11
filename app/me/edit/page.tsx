import { EditProfileClient } from "@/components/profile/EditProfileClient";

/**
 * /me/edit — 编辑当前默认档案（保存后回 /me）
 */
export default function MeEditPage() {
  return <EditProfileClient redirectTo="/me" missing="onboarding" />;
}
