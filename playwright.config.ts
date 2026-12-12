import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const firefoxHome = resolve("node_modules/.tmp/firefox");
if (process.platform === "darwin") mkdirSync(firefoxHome, { recursive: true });
export default defineConfig({
  testDir: "./e2e",
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4719", trace: "retain-on-failure" },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    use: {
      browserName,
      launchOptions:
        browserName === "firefox" && process.platform === "darwin"
          ? { env: { ...process.env, CFFIXED_USER_HOME: firefoxHome } }
          : {},
    },
  })),
  webServer: { command: "npm run preview -- --host 127.0.0.1 --port 4719 --strictPort", port: 4719 },
});
