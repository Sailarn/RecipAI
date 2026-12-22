import { defineConfig, devices } from "@playwright/test";

// Smoke checks against the deployed app (no local server, no test database).
// Read-only by design: production holds real users' data. See
// docs/qa/smoke-checklist.md.
const BASE_URL = process.env.PROD_URL || "https://recip-ai-wine.vercel.app";
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e/prod",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 2,
  reporter: isCI
    ? [["list"], ["html", { open: "never" }], ["github"]]
    : [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "prod-setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "prod-chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["prod-setup"],
    },
    {
      name: "prod-mobile-safari",
      use: { ...devices["iPhone 15 Pro"] },
      dependencies: ["prod-setup"],
    },
  ],
});
