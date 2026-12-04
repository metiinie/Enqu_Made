import { existsSync } from "node:fs";
import { defineConfig, devices, chromium } from "@playwright/test";

const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseUrl ?? "http://127.0.0.1:3100";

function resolveLaunchOptions() {
  if (existsSync(chromium.executablePath())) {
    return {};
  }
  if (
    process.platform === "win32" &&
    existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")
  ) {
    return { launchOptions: { channel: "chrome" as const } };
  }
  return {};
}

const browserOverrides = resolveLaunchOptions();

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL,
    trace: "on-first-retry",
    ...browserOverrides,
  },
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          command: "node tests/e2e/support/start-test-env.mjs",
          url: "http://127.0.0.1:3100/",
          reuseExistingServer: false,
          timeout: 120000,
        },
      }),
  projects: [
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 800 } },
    },
    {
      name: "desktop-chrome",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
