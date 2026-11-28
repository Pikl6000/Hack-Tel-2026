import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests of the key flows against an already running stack (Docker dev or prod).
 *   npm run docker:prod && npm run e2e
 *   E2E_BASE_URL=https://example.app E2E_ALLOW_REMOTE=1 npm run e2e
 */
const baseURL = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const host = new URL(baseURL).hostname;
const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";

if (!isLocal && process.env.E2E_ALLOW_REMOTE !== "1") {
  throw new Error(
    `Refusing to run mutating E2E tests against non-local URL (${baseURL}). ` +
      `Set E2E_ALLOW_REMOTE=1 if this is a disposable test instance.`,
  );
}

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  // Tests share the backend store (and organizer demo account for photos), so run serially.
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
