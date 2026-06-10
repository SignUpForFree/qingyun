import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/client", () => ({
  getDb: vi.fn(),
}));

import { getDb } from "@/lib/db/client";
import { findLatestConversationId } from "./resolve-entry";

describe("findLatestConversationId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("有记录时返回 id", async () => {
    (getDb as unknown as { mockReturnValue: (v: unknown) => void }).mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: () => Promise.resolve([{ id: "conv-latest" }]),
            }),
          }),
        }),
      }),
    });
    const id = await findLatestConversationId("user-1");
    expect(id).toBe("conv-latest");
  });

  it("无记录时返回 null", async () => {
    (getDb as unknown as { mockReturnValue: (v: unknown) => void }).mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: () => Promise.resolve([]),
            }),
          }),
        }),
      }),
    });
    const id = await findLatestConversationId("user-1");
    expect(id).toBeNull();
  });
});
