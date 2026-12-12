import { test, expect } from "@playwright/test";
const owner = {
  name: "Studio Owner",
  id: "admin-id",
  role: "admin",
  login: "owner",
  avatar: "",
  provider: "google",
  linked: ["google"],
};
const now = Date.UTC(2026, 11, 12, 8);
const overview = {
  now,
  accounts: { total: 2, blocked: 0, today: 1, week: 2, month: 2 },
  projects: [{ mode: "dots", total: 1, nodes: 6, bytes: 3056, updated: now }],
  metrics: [
    { day: "2026-12-12", kind: "start", detail: "", total: 0, latest: now },
    { day: "2026-12-12", kind: "exports", detail: "png", total: 3, latest: now },
  ],
  sessions: 2,
  version: "1.2.1",
};
test("a guest cannot open the panel from a static fallback", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("canvas[data-stage]")).toBeVisible();
  await expect(page.getByText("Admin Panel")).toHaveCount(0);
});
test("admin reporting, user filters, confirmation, history and mobile layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = {
    id: "target",
    name: "Sample User",
    role: "user",
    providers: "github",
    status: "active",
    lastSeen: now,
    created: now,
    avatar: "",
    sessions: 1,
    projects: 1,
  };
  let actions = 0;
  await page.route("**/api/me", (r) => r.fulfill({ json: { providers: ["google", "github"], user: owner } }));
  await page.route("**/api/admin/**", (r) => {
    const url = new URL(r.request().url());
    expect(r.request().headers()["x-account"]).toBe(owner.id);
    if (url.pathname.endsWith("/overview")) return r.fulfill({ json: overview });
    if (url.pathname.endsWith("/users")) {
      const rows = user.name.toLowerCase().includes(url.searchParams.get("q") || "") ? [user] : [];
      return r.fulfill({ json: { rows, total: rows.length } });
    }
    if (url.pathname.endsWith("/users/target")) {
      expect(r.request().method()).toBe("POST");
      expect(r.request().postDataJSON()).toEqual({ action: "block" });
      actions++;
      user.status = "blocked";
      user.sessions = 0;
      return r.fulfill({ json: { ok: true } });
    }
    if (url.pathname.endsWith("/audit"))
      return r.fulfill({
        json: {
          rows: [
            {
              id: 1,
              at: now,
              actor: owner.id,
              actorName: owner.name,
              target: user.id,
              targetName: user.name,
              action: "block",
            },
          ],
          total: 1,
        },
      });
    return r.abort();
  });
  await page.goto("/admin");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByText("PNG", { exact: true })).toBeVisible();
  await button("30 days").click();
  await page.getByLabel("Chart metric").selectOption("exports");
  await expect(page.getByText("12 Dec · 3", { exact: true })).toBeVisible();
  await button("Users").click();
  await page.getByLabel("Search users").fill("nobody");
  await expect(page.getByText("No results")).toBeVisible();
  await page.getByLabel("Search users").fill("sample");
  await button("Block").click();
  await button("Cancel").click();
  expect(actions).toBe(0);
  await button("Block").click();
  await page.getByRole("dialog").getByRole("button", { name: "Block" }).click();
  await expect(button("Unblock")).toBeVisible();
  expect(actions).toBe(1);
  await button("System").click();
  await expect(page.getByText("Save conflicts")).toBeVisible();
  await button("Audit log").click();
  await expect(page.getByText(user.name)).toBeVisible();
  expect(
    await page.locator("table").evaluate((el) => el.scrollWidth <= el.parentElement!.clientWidth),
  ).toBeTruthy();
});
