"use client";

import { useParams } from "next/navigation";
import { EditProfileClient } from "@/components/profile/EditProfileClient";

/**
 * /me/profiles/[id]/edit — 编辑特定档案（保存后回 /me/profiles）
 */
export default function EditProfilePage() {
  const { id } = useParams<{ id: string }>();
  return <EditProfileClient id={id} redirectTo="/me/profiles" missing="notFound" />;
}
