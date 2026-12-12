import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("canvas[data-stage]")).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
});
test("draft, fork, undo, redo, reload", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "Glyph" });
  await input.fill("Ж");
  await page.getByText("⑂ Fork", { exact: true }).click();
  const nodes = page.locator("[data-gg-node]");
  await expect(nodes).toHaveCount(7);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(nodes).toHaveCount(6);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(nodes).toHaveCount(7);
  await page.reload();
  await expect(input).toHaveValue("Ж");
  await expect(nodes).toHaveCount(7);
});
test("small phone keeps canvas, controls and export accessible", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByText("Adjust", { exact: true }).click();
  await expect(page.locator("canvas[data-stage]")).toBeInViewport();
  await expect(page.getByRole("slider", { name: "Scale" })).toBeVisible();
  await page.getByText("Export ↗").click();
  await expect(page.getByRole("dialog")).toBeInViewport();
  expect(await page.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("frozen output scales geometry, with pure SVG as reference", async ({ page }) => {
  await page.keyboard.press("f");
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog");
  for (const size of [512, 2048]) {
    await dialog.getByText(size + " px", { exact: true }).click();
    const download = page.waitForEvent("download");
    await dialog.getByText("Export PNG").click();
    const buffer = await readFile(await (await download).path());
    expect(buffer.readUInt32BE(16)).toBe(size);
    const coverage = await page.evaluate(
      async (url) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        const cv = document.createElement("canvas");
        cv.width = cv.height = 64;
        const ctx = cv.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, 64, 64);
        const data = ctx.getImageData(0, 0, 64, 64).data;
        return Array.from(data).filter((_, i) => i % 4 === 3);
      },
      "data:image/png;base64," + buffer.toString("base64"),
    );
    expect(Math.max(...coverage)).toBeGreaterThan(10);
    if (size === 512)
      await page.evaluate((data) => sessionStorage.setItem("ref", JSON.stringify(data)), coverage);
    else
      expect(
        await page.evaluate((data) => {
          const ref = JSON.parse(sessionStorage.getItem("ref")!);
          return data.reduce((sum, v, i) => sum + Math.abs(v - ref[i]), 0) / data.length;
        }, coverage),
      ).toBeLessThan(12);
  }
  await dialog.getByText("SVG", { exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog.getByText("Export SVG").click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain("<circle");
  expect(svg).not.toContain("<image");
});
