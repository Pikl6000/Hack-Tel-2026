import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests of the key flows against an already running stack (Docker dev or prod).
 *   npm run docker:prod && npm run e2e
 *   E2E_BASE_URL=https://example.app npm run e2e
 */
const baseURL = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  // The tests share the seeded demo accounts (Jana, Petra), so they run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The dev server compiles a page on its first hit.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [["github"], ["list"], ["html", { outputFolder: "./playwright-report", open: "never" }]]
    : [["list"], ["html", { outputFolder: "./playwright-report", open: "never" }]],
  use: {
    baseURL,
    locale: "en-GB",
    timezoneId: "Europe/Bratislava",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // Mobile first: the attendee app is used on phones at the venue.
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
});
