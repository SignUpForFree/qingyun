import { test, expect } from "@playwright/test";

/**
 * 首页 ?intent=：续最近会话 + 在同会话内 auto-send 开场触发功能。
 */
test.describe("chat intent smoke (M2.30)", () => {
  test("divination: ?intent=divination → 引导卡", async ({ page }) => {
    await page.goto("/chat?intent=divination");
    await expect(page.locator("body")).toContainText(/抽签|抽灵签|签|占卜/i, {
      timeout: 30_000,
    });
    const dimChip = page
      .locator("button")
      .filter({ hasText: /综合|事业|财运|感情|人际|平安/i })
      .first();
    await expect(dimChip).toBeVisible({ timeout: 30_000 });
  });

  test("dream: ?intent=dream → 解梦引导", async ({ page }) => {
    await page.goto("/chat?intent=dream");
    await expect(page.locator("body")).toContainText(/解梦|梦/i, { timeout: 30_000 });
  });

  test("bazi: ?intent=bazi → profile / form", async ({ page }) => {
    await page.goto("/chat?intent=bazi");
    await expect(page.locator("body")).toContainText(/八字|档案|出生/i, {
      timeout: 30_000,
    });
  });

  test("meihua: ?intent=meihua → 测算引导", async ({ page }) => {
    await page.goto("/chat?intent=meihua");
    await expect(page.locator("body")).toContainText(/测算|梅花|数字|档案/i, {
      timeout: 30_000,
    });
  });
});
