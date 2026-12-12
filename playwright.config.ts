import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4719", trace: "retain-on-failure" },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
  webServer: { command: "npm run preview -- --host 127.0.0.1 --port 4719 --strictPort", port: 4719 },
});
