import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests for the main user journey (tests/e2e/journey.spec.ts).
 *
 * These run against a *running, configured* app (dev server or preview) backed
 * by a live Supabase project. They are not part of `npm test` (unit suite).
 *   - Start the app:   npm run dev   (needs .env.local with Supabase keys)
 *   - Run the suite:   npm run test:e2e
 * Set PLAYWRIGHT_CHROMIUM_PATH to use a custom Chromium binary (sandbox use).
 */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: chromiumPath
          ? {
              executablePath: chromiumPath,
              args: ["--no-sandbox", "--disable-gpu", "--no-zygote", "--single-process"],
            }
          : {},
      },
    },
  ],
});
