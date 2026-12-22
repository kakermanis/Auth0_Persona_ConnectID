/**
 * storefront/playwright.config.ts
 *
 * Config for Area 4 of docs/implementation/slice1b-test-plan.md — the one part of the
 * Slice 1b test plan that genuinely requires a real browser driving the
 * real Auth0 Universal Login redirect/callback cycle against the real
 * tenant, rather than a mocked seam (that's Area 5, covered by
 * app/api/**\/route.test.ts's node:test suite).
 *
 * Requires storefront/.env.local (real Auth0 tenant runtime config —
 * AUTH0_DOMAIN/AUTH0_CLIENT_ID/AUTH0_CLIENT_SECRET/AUTH0_SECRET/
 * APP_BASE_URL) and storefront/.env.test.local (E2E_AUTH0_TEST_EMAIL/
 * E2E_AUTH0_TEST_PASSWORD for the fixture test user) to be present —
 * both are gitignored and populated locally, never committed.
 *
 * `webServer` starts the real `next dev` server so Playwright has
 * something to drive; it loads both env files the same way Next.js
 * itself would (`.env.local` then `.env.test.local` on top, so the E2E
 * credentials are additive to, not a replacement for, the real tenant
 * config).
 */
import { defineConfig } from "@playwright/test";
import path from "node:path";

// Load .env.test.local into THIS process's env too (not just the
// webServer child's) — test files' `test.skip(!TEST_EMAIL, ...)` guard
// evaluates in the Playwright test runner process, which is this one.
for (const [key, value] of Object.entries(loadDotEnvTestLocal())) {
  if (process.env[key] === undefined) {
    process.env[key] = value;
  }
}

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: process.env.APP_BASE_URL ?? "http://localhost:3000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: process.env.APP_BASE_URL ?? "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
    env: {
      // next dev already loads .env.local automatically from cwd; we only
      // need to layer the E2E-only fixture credentials on top here, since
      // those live in a separate file by design (see file header).
      ...loadDotEnvTestLocal(),
    },
  },
});

function loadDotEnvTestLocal(): Record<string, string> {
  // Minimal, dependency-free .env parser — avoids adding a dotenv
  // dependency just for this one local test-fixture file.
  const fs = require("node:fs");
  const filePath = path.join(__dirname, ".env.test.local");
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const contents = fs.readFileSync(filePath, "utf-8") as string;
  const result: Record<string, string> = {};
  for (const line of contents.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    result[key] = value;
  }
  return result;
}
