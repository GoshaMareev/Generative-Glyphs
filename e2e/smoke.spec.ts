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
test("a locked parameter resists editing and reset until unlocked", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Scale", exact: true });
  const value = page.getByRole("spinbutton", { name: "Scale value" });
  const label = page.getByText("Scale", { exact: true });
  await value.fill("0.71");
  await page.getByRole("button", { name: "Lock Scale", exact: true }).click();
  await expect(slider).toBeDisabled();
  await expect(value).toBeDisabled();
  await expect(page.getByRole("button", { name: "Unlock Scale" })).toHaveAttribute("title", "Unlock to edit");
  // The label inherits the disabled slider’s actionability. Send a real double-click.
  await label.dblclick({ force: true });
  await expect(slider).toHaveValue("0.71");
  await page.keyboard.press("m");
  await expect(page.locator("[data-gg-node]")).toHaveCount(7);
  await expect(value).toHaveValue("0.71");
  await page.reload();
  await expect(slider).toBeDisabled();
  await expect(value).toHaveValue("0.71");
  await page.getByRole("button", { name: "Unlock Scale" }).click();
  await expect(slider).toBeEnabled();
  await expect(value).toBeEnabled();
  await slider.press("ArrowRight");
  await expect(value).toHaveValue("0.72");
  await label.dblclick();
  await expect(slider).toHaveValue("0.42");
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
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  else
    await page.evaluate(() => {
      // Firefox/WebKit lack Playwright clipboard grants. Exercise the real snippet in a blank page.
      let value = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            value = text;
          },
          readText: async () => value,
        },
      });
    });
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
test("exports Latin, Russian including Ё and digits as 128 SVG and 128 PNG tiles", async ({ page }) => {
  const { unzipSync, strFromU8 } = await import("fflate");
  await page.getByRole("button", { name: "Alphabet" }).click();
  await expect(page.getByRole("alert")).toContainText("Fallback");
  await page.getByRole("button", { name: "Use Noto Sans" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const dl = page.waitForEvent("download", { timeout: 45000 });
  await page.getByText("Download ZIP · SVG + PNG").click();
  const archive = unzipSync(await readFile(await (await dl).path()));
  expect(Object.keys(archive)).toHaveLength(259);
  expect(archive["sheet.png"]).toBeTruthy();
  expect(strFromU8(archive["sheet.svg"])).toContain('viewBox="0 0 3072 2816"');
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.characters).toHaveLength(128);
  expect(manifest.settings.chars).toContain("Ё");
  expect(manifest.settings.chars).toContain("ё");
  for (const { code } of manifest.characters) {
    expect(strFromU8(archive["svg/" + code + ".svg"])).toContain("<circle");
    expect(archive["png/" + code + ".png"][0]).toBe(137);
  }
});
test("keeps the gallery read-only on a share URL until explicitly saved", async ({ page }) => {
  const key = "generative-glyphs.hybrid.v1";
  await page.getByText("⑂ Fork", { exact: true }).click();
  await page.waitForFunction((k) => !!localStorage.getItem(k), key);
  const before = await page.evaluate((k) => localStorage.getItem(k), key);
  await page.goto("/?share=1#g=" + encodeURIComponent(JSON.stringify({ c: "Q", p: {}, t: 1 })));
  await expect(page.getByText("Shared glyph", { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toEqual(before);
  await page.getByText("Save to my gallery").click();
  await expect(page.locator("[data-gg-node]")).toHaveCount(8);
  await expect(page.getByRole("textbox", { name: "Glyph" })).toHaveValue("&");
});
test("JSON import previews, backs up and can be undone", async ({ page }) => {
  await page.getByText("Project", { exact: true }).click();
  const file = page.getByLabel("Open JSON");
  await file.setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByRole("alert")).toContainText("Cannot open");
  const old = { schemaVersion: 1, nodes: [{ id: "n1", char: "R", mode: "scan", params: {} }] };
  await file.setInputFiles({
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(old)),
  });
  const dl = page.waitForEvent("download");
  await page.getByText("Back up and replace").click();
  expect(JSON.parse(await readFile(await (await dl).path(), "utf8")).nodes).toHaveLength(6);
  await expect(page.locator("[data-gg-node]")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-gg-node]")).toHaveCount(6);
});
test("exports a PNG sequence and a short video or explicit fallback", async ({ page }) => {
  const { unzipSync } = await import("fflate");
  // Pause the live preview while the runner encodes 24 independent frames.
  await page.getByRole("button", { name: /Freeze/ }).click();
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("PNG ZIP", { exact: true }).click();
  await dialog.getByText("512 px", { exact: true }).click();
  await dialog.getByRole("combobox").selectOption("1");
  const [seq] = await Promise.all([
    page.waitForEvent("download", { timeout: 45000 }),
    dialog.getByText("Export SEQUENCE").click(),
  ]);
  const frames = unzipSync(await readFile(await seq.path()));
  expect(Object.keys(frames)).toHaveLength(24);
  for (let i = 0; i < 24; i++) {
    const frame = Buffer.from(frames[`frame-${String(i).padStart(4, "0")}.png`]);
    expect(frame.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(frame.readUInt32BE(16)).toBe(512);
    expect(frame.readUInt32BE(20)).toBe(512);
  }
  await dialog.getByText("Video", { exact: true }).click();
  const video = page.waitForEvent("download", { timeout: 12000 });
  await dialog.getByText("Export video").click();
  const file = await video;
  expect(file.suggestedFilename()).toMatch(/\.(webm|mp4|gif)$/);
  expect((await readFile(await file.path())).length).toBeGreaterThan(250);
});
test("same locked seed and phase survive reload and switch across all modes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const stage = page.locator("[data-stage]");
  const hashes: string[] = [];
  for (const n of ["1", "2", "3", "4", "5"]) {
    await page.keyboard.press(n);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    hashes.push(await stage.evaluate((el) => (el as HTMLCanvasElement).toDataURL()));
  }
  expect(new Set(hashes).size).toBe(5);
  await page.keyboard.press("1");
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  expect((await stage.evaluate((el) => (el as HTMLCanvasElement).toDataURL())) === hashes[0]).toBe(true);
});
