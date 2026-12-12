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
test("two variations, gene lock, breeding and timeline", async ({ page }) => {
  await page.getByTitle("Lock Scale").click();
  await page.getByText("Variations", { exact: true }).click();
  for (const i of [1, 2]) await page.getByRole("button", { name: "Variant " + i, exact: true }).click();
  await page.getByText("Save selected (2)").click();
  await expect(page.locator("[data-gg-node]")).toHaveCount(8);
  await page.getByText("◇ Breed").click();
  await expect(page.locator("[data-gg-node]")).toHaveCount(9);
  await expect(page.getByRole("slider", { name: "Scale" })).toHaveValue("0.42");
  await page.getByText("Timeline", { exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByText("n1 · root").click();
  await d.getByText("n9 · breed").click();
  await d.getByText("Play timeline").click();
  await expect(page.getByText("Stop timeline")).toBeVisible();
});
test("local font and JSON stay portable without font bytes", async ({ page }) => {
  await page
    .getByLabel("Upload typeface")
    .setInputFiles("node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2");
  const font = page.getByRole("combobox", { name: "Typeface" });
  await expect(font).toHaveValue(/^local-/);
  await page.waitForFunction(() => localStorage.getItem("generative-glyphs.hybrid.v1")?.includes("local-"));
  await page.reload();
  await expect(font).toHaveValue(/^local-/);
  await expect(font.locator("option:checked")).toContainText("woff2");
  await page.getByText("Project", { exact: true }).click();
  const dl = page.waitForEvent("download");
  await page.getByText("Download JSON").click();
  const json = await readFile(await (await dl).path(), "utf8");
  expect(JSON.parse(json).font).toEqual(await font.inputValue());
  expect(json).not.toContain("woff2");
});
test("animation worker exports a decodable GIF", async ({ page }) => {
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("GIF", { exact: true }).click();
  await dialog.getByRole("combobox").selectOption("1");
  const dl = page.waitForEvent("download", { timeout: 12000 });
  await dialog.getByText("Export GIF", { exact: true }).click();
  const gif = await readFile(await (await dl).path());
  expect(gif.subarray(0, 6).toString()).toBe("GIF89a");
  expect(
    await page.evaluate(
      async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.width;
      },
      "data:image/gif;base64," + gif.toString("base64"),
    ),
  ).toBe(360);
});
test("exported embed draws without the lab or a font request", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard test requires clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.keyboard.press("e");
  await page.getByText("Copy animated embed").click();
  await expect(page.getByText("Embed copied")).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const target = await context.newPage();
  await target.setContent(text + text);
  await expect(target.locator("canvas")).toHaveCount(2);
  await target.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("canvas")).every((el) =>
        el
          .getContext("2d")!
          .getImageData(0, 0, 1024, 1024)
          .data.some((n) => n > 0),
      ),
    null,
    { timeout: 3000 },
  );
});
