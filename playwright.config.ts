import { defineConfig } from "@playwright/test";

const requiredEnvironment = [
  "BMW_UI_STORAGE_STATE",
  "BMW_UI_SITE_ID",
  "BMW_UI_GYM_SITE_ID",
  "BMW_UI_GYM_PUBLIC_PATH",
];
for (const name of requiredEnvironment) {
  if (!process.env[name]?.trim()) {
    throw new Error("Responsive browser acceptance requires " + name + ". See docs/ui-responsive-testing.md.");
  }
}

const storageState = process.env.BMW_UI_STORAGE_STATE as string;

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "**/*.pw.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  use: {
    baseURL: process.env.BMW_BASE_URL || "http://127.0.0.1:3000",
    browserName: "chromium",
    storageState,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
});
