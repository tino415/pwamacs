import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 7493;
const origin = `http://localhost:${port}`;

process.env.PWAMACS_E2E_HOME ??= mkdtempSync(join(tmpdir(), "pwamacs-e2e-"));
process.env.PWAMACS_E2E_ACCOUNT_HOME ??= mkdtempSync(join(tmpdir(), "pwamacs-e2e-account-"));
process.env.PWAMACS_E2E_ORIGIN = origin;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: origin,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node dist/server/main.js serve",
    url: `${origin}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    env: {
      PWAMACS_LISTEN: `127.0.0.1:${port}`,
      PWAMACS_ORIGIN: origin,
      PWAMACS_HOME: process.env.PWAMACS_E2E_HOME,
      HOME: process.env.PWAMACS_E2E_ACCOUNT_HOME,
    },
  },
});
