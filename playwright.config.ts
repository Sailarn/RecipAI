import { defineConfig, devices } from "@playwright/test";
import { SIGNED_IN_STATE } from "./e2e/data/users";

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;
const isCI = Boolean(process.env.CI);

// CI builds in its own step; locally the server is built on demand, and an
// already running one is reused.
const serverCommand = isCI
  ? "bun run e2e:start"
  : "bun run e2e:build && bun run e2e:start";

export default defineConfig({
  testDir: "./e2e/tests",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI
    ? [["list"], ["html", { open: "never" }], ["github"]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: SIGNED_IN_STATE },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: serverCommand,
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 300_000,
  },
});
