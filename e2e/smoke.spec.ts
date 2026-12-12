import { test, expect } from "@playwright/test";
test("renders a stage", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("canvas[data-stage]")).toBeVisible();
});
