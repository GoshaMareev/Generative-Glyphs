import { test, expect } from "@playwright/test";
test("guest projects duplicate independently and preserve the last open project", async ({ page }) => {
  await page.goto("/");
  const library = page.getByRole("button", { name: "My Projects", exact: true });
  const glyph = page.getByRole("textbox", { name: "Glyph" });
  await glyph.fill("Ж");
  await library.click();
  await page.getByRole("button", { name: "Manage Untitled" }).click();
  await page.getByText("Duplicate", { exact: true }).click();
  await page.getByLabel("Project name").fill("Cyrillic");
  await page.getByText("Duplicate", { exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(glyph).toHaveValue("Ж");
  await glyph.fill("Я");
  await page.reload();
  await expect(glyph).toHaveValue("Я");
  await library.click();
  await page.getByLabel("Open Untitled", { exact: true }).click();
  await expect(glyph).toHaveValue("Ж");
  await library.click();
  await page.getByText("＋ New project").click();
  await page.getByLabel("Project name").fill("Latin");
  await page.getByText("Create", { exact: true }).click();
  await expect(glyph).toHaveValue("&");
  await page.setViewportSize({ width: 390, height: 844 });
  await library.click();
  await expect(page.getByRole("dialog").locator("canvas")).toHaveCount(3);
  await expect(page.getByRole("dialog")).toBeInViewport();
  await page.getByLabel("Manage Cyrillic").click();
  await page.getByText("Delete…").click();
  await page.getByRole("dialog").getByText("Delete", { exact: true }).click();
  await expect(page.getByLabel("Manage Cyrillic")).toHaveCount(0);
  await expect(page.getByLabel("Open Latin")).toBeVisible();
});
test("both sign-ins offer an explicit guest copy and use separate endpoints", async ({ page }) => {
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { providers: ["google", "github"], user: null } }),
  );
  for (const p of ["Google", "GitHub"]) {
    const path = "/auth/" + p.toLowerCase() + "/login";
    await page.route("**" + path, (r) => r.fulfill({ contentType: "text/html", body: "Test provider" }));
    await page.goto("/");
    await page.getByText("Sign in", { exact: true }).click();
    const copy = page.getByRole("dialog").getByRole("checkbox", { name: /Copy .* to my account/ });
    await expect(copy).not.toBeChecked();
    if (p === "Google") await copy.check();
    await page.getByText("Continue with " + p).click();
    await page.waitForURL("**" + path);
    expect(await page.evaluate(() => sessionStorage.getItem("gg.copy"))).toBe(
      p === "Google" ? "default" : null,
    );
  }
});
