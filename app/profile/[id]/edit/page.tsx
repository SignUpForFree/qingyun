"use client";

import { useParams } from "next/navigation";
import { EditProfileClient } from "@/components/profile/EditProfileClient";

/**
 * /profile/[id]/edit — 首页独立入口的档案编辑（保存后回 /profile 列表）
 */
export default function HomeEditProfilePage() {
  const { id } = useParams<{ id: string }>();
  return <EditProfileClient id={id} redirectTo="/profile" missing="notFound" />;
}
