import "dotenv/config";
import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3100";
// Keep synthetic logins in this run independent of local demo quotas and sessions.
process.env.TALENTLENS_E2E_SECRET ??= randomBytes(32).toString("hex");
const authSecret = process.env.TALENTLENS_E2E_SECRET;
process.env.AUTH_SECRET = authSecret;

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { baseURL, actionTimeout: 20_000, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
  ],
  webServer: {
    command: "npm run start -- --port 3100",
    url: `${baseURL}/api/health`,
    timeout: 120_000,
    env: {
      AUTH_SECRET: authSecret, APP_ORIGIN: baseURL, APP_DATA_MODE: "synthetic_demo", AI_PROVIDER: "fixture",
      OPENAI_COMPATIBLE_API_KEY: "", GEMINI_API_KEY: "",
    },
  },
});
