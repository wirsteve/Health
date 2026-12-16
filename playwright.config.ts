import { defineConfig, devices } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";

/**
 * End-to-end tests run the production build against a dedicated database
 * (coach_e2e by default) with Peloton in fixture mode and no LLM.
 * Every secret here is generated per run; nothing real is used.
 */
export const E2E_PASSPHRASE = "e2e-test-passphrase-not-secret";
const salt = randomBytes(16);
const hash = scryptSync(E2E_PASSPHRASE, salt, 64, { N: 16384, r: 8, p: 1 });
const PORT = Number(process.env.E2E_PORT ?? 3200);
/** The journey recreates its database, so each browser runs as its own invocation: E2E_BROWSER=webkit pnpm test:e2e */
const BROWSER = process.env.E2E_BROWSER === "webkit" ? "webkit" : "chromium";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  // No retries: the journey is serial over one fresh database, so a retry would restart at sign-in
  // on an already onboarded account and fail for the wrong reason.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: `playwright-report/${BROWSER}` }]] : "list",
  outputDir: `test-results/${BROWSER}`,
  // The phone is in a different zone from the server default, so the app's time zone sync is exercised.
  use: { baseURL: `http://localhost:${PORT}`, ...devices["iPhone 13"], browserName: BROWSER, trace: "off", timezoneId: "America/Chicago" },
  globalSetup: "./tests/e2e/global-setup.ts",
  webServer: {
    command: `node .next/standalone/server.js`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e",
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      SESSION_SECRET: randomBytes(48).toString("base64url"),
      APP_PASSPHRASE_HASH: `scrypt:${salt.toString("base64")}:${hash.toString("base64")}`,
      PELOTON_MODE: "fixture",
      LLM_PROVIDER: "none",
      APP_TIMEZONE: "America/New_York",
      APP_BASE_URL: `http://localhost:${PORT}`,
      // The Apple Health test makes its key in Settings; a developer's own .env must not pre-set one.
      HEALTH_INGEST_TOKEN: "",
    },
  },
});
