import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { memoryPersona } from "@/lib/db/schema";

/** 第一层人格：traits 为分类 → 文本碎片数组的 JSON */
export type PersonaTraits = Record<string, string[]>;

export async function getPersona(userId: string): Promise<PersonaTraits> {
  const db = getDb();
  const [row] = await db
    .select({ traits: memoryPersona.traits })
    .from(memoryPersona)
    .where(eq(memoryPersona.user_id, userId))
    .limit(1);
  if (!row) return {};
  return safeParse(row.traits);
}

/**
 * 增量 merge 人格（规则：仅增量补充 / 不覆盖 / 不删除）。
 * 同分类下去重（完全一致的碎片不重复写）。
 */
export async function mergePersona(userId: string, delta: PersonaTraits): Promise<void> {
  if (!delta || Object.keys(delta).length === 0) return;
  const db = getDb();
  const current = await getPersona(userId);
  const merged: PersonaTraits = { ...current };
  for (const [cat, frags] of Object.entries(delta)) {
    const existing = new Set(merged[cat] ?? []);
    for (const f of frags) {
      const t = f.trim();
      if (t) existing.add(t);
    }
    merged[cat] = [...existing];
  }
  const now = new Date().toISOString();
  await db
    .insert(memoryPersona)
    .values({ user_id: userId, traits: JSON.stringify(merged), revision: 1, updated_at: now })
    .onConflictDoUpdate({
      target: memoryPersona.user_id,
      set: {
        traits: JSON.stringify(merged),
        revision: sql`${memoryPersona.revision} + 1`,
        updated_at: now,
      },
    });
}

/** 把人格 traits 拍平成可读文本（注入 prompt 用） */
export function personaToText(traits: PersonaTraits): string {
  const lines: string[] = [];
  for (const [cat, frags] of Object.entries(traits)) {
    if (frags.length === 0) continue;
    lines.push(`- ${cat}：${frags.join("；")}`);
  }
  return lines.join("\n");
}

function safeParse(raw: string | null): PersonaTraits {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? (v as PersonaTraits) : {};
  } catch {
    return {};
  }
}
