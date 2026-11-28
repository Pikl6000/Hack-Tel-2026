import { expect, type Locator, type Page } from "@playwright/test";

/** Event under test. The flows use the seeded TECH FORWARD demo data. */
export const SLUG = process.env.E2E_EVENT_SLUG ?? "tech-forward";
export const eventPath = (path = "") => `/e/${SLUG}${path}`;

/** Quick demo accounts on the Sign in page (aria-label "Sign in as …"). */
export const DEMO = {
  attendee: { label: "Jana · internal attendee", firstName: "Jana" },
  organizer: { label: "Petra · organizer", firstName: "Petra" },
} as const;

/** Sonner toasts (status messages after an action). */
export function toasts(page: Page): Locator {
  return page.locator("[data-sonner-toast]");
}

/** Signs in through the UI with a quick demo account and lands on `next`. */
export async function signIn(page: Page, who: keyof typeof DEMO, next = eventPath("/my")) {
  const account = DEMO[who];
  await page.goto(`${eventPath("/login")}?next=${encodeURIComponent(next)}`);
  await page.getByRole("button", { name: `Sign in as ${account.label}` }).click();
  await expect(toasts(page).filter({ hasText: `Welcome, ${account.firstName}!` })).toBeVisible();
  await page.waitForURL((url) => url.pathname === next.split("?")[0].split("#")[0]);
}

/**
 * Sets the demo clock (cookie `ba_now`) through the API, for test setup.
 * `page.request` shares cookies with the browser context, so pages see the same time.
 */
export async function setClock(page: Page, at: string | null) {
  const res = await page.request.post("/api/demo/clock", { data: { at } });
  expect(res.ok(), `POST /api/demo/clock → ${res.status()}`).toBeTruthy();
}

/** Clicks a preset of the presenter's demo clock (Home / Now) and waits until it is applied. */
export async function pickClockPreset(page: Page, label: string) {
  const preset = page.getByRole("button", { name: label, exact: true });
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/demo/clock") && r.request().method() === "POST" && r.ok()),
    preset.click(),
  ]);
}

/** Empties the signed-in attendee's personal agenda, so every run starts from the seed state. */
export async function clearMyAgenda(page: Page) {
  const res = await page.request.get("/api/me/registrations");
  expect(res.ok(), `GET /api/me/registrations → ${res.status()}`).toBeTruthy();
  const { registrations } = (await res.json()) as { registrations: { sessionId: string }[] };
  for (const { sessionId } of registrations) {
    const del = await page.request.delete(`/api/me/registrations?sessionId=${encodeURIComponent(sessionId)}`);
    expect(del.ok(), `DELETE registration ${sessionId} → ${del.status()}`).toBeTruthy();
  }
}

/** Session card on the agenda, found by its exact title. */
export function sessionCard(page: Page, title: string): Locator {
  return page.getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

/** A small valid PNG (8×8 magenta) that the browser can decode and resize before upload. */
export const TEST_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGN4xFCCFTEMLQkAhDdVgZJenzUAAAAASUVORK5CYII=",
  "base64",
);
