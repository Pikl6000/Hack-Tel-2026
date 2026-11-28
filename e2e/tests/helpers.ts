import { expect, type Locator, type Page } from "@playwright/test";
import { COPY } from "./copy";

/** Event under test. The flows use the seeded TECH FORWARD demo data. */
export const SLUG = process.env.E2E_EVENT_SLUG ?? "tech-forward";
export const eventPath = (path = "") => `/e/${SLUG}${path}`;

/** Seeded identities; all sign-ins must confirm a link delivered over SMTP. */
export const DEMO = {
  attendee: { email: "jana@techforward.example", label: "Jana · internal attendee", firstName: "Jana" },
  organizer: { email: "petra@techforward.example", label: "Petra · organizer", firstName: "Petra" },
} as const;

/** Sonner toasts (status messages after an action). */
export function toasts(page: Page): Locator {
  return page.locator("[data-sonner-toast]");
}

/** Read only a newly delivered message for the exact address in the local test inbox. */
async function confirmEmailedLink(page: Page, email: string, since: number, next: string, kind: "attendee" | "admin" = "attendee") {
  await expect(page.getByRole("heading", { name: COPY.login.sentHeading })).toBeVisible();
  const inbox = (process.env.MAILPIT_URL ?? "http://localhost:8025").replace(/\/$/, "");
  let link: string | undefined;
  await expect.poll(async () => {
    const res = await fetch(`${inbox}/api/v1/messages`);
    if (!res.ok) throw new Error(`Mailpit returned ${res.status}`);
    const { messages } = await res.json() as { messages: { ID: string; Created: string; To: { Address: string }[] }[] };
    const message = messages.find((m) => Date.parse(m.Created) >= since && m.To.some((to) => to.Address.toLowerCase() === email.toLowerCase()));
    if (!message) return false;
    const detail = await (await fetch(`${inbox}/api/v1/message/${message.ID}`)).json() as { Text: string };
    link = detail.Text.match(/https?:\/\/[^\s]+/)?.[0];
    return Boolean(link);
  }, { timeout: 15_000, message: "A fresh sign-in e-mail should arrive in Mailpit" }).toBe(true);
  expect(new URL(link!).origin).toBe(new URL(page.url()).origin);
  const mePath = kind === "admin" ? "/api/admin/me" : "/api/me";
  const before = await page.request.get(mePath);
  expect((await before.json())[kind]).toBeNull();
  await page.goto(link!);
  await expect(page.getByRole("button", { name: COPY.login.confirmButton, exact: true })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect((await (await page.request.get(mePath)).json())[kind]).toBeNull();
  await page.getByRole("button", { name: COPY.login.confirmButton, exact: true }).click();
  await page.waitForURL((url) => url.pathname === next.split("?")[0].split("#")[0]);
  return link!;
}

/** Signs in through the UI and the actual SMTP-delivered link; no session bypass. */
export async function signIn(page: Page, who: keyof typeof DEMO, next = eventPath("/my")) {
  const account = DEMO[who];
  await page.goto(`${eventPath("/login")}?next=${encodeURIComponent(next)}`);
  await page.getByLabel(COPY.login.emailLabel).fill(account.email);
  const since = Date.now();
  await page.getByRole("button", { name: COPY.login.sendLinkButton }).click();
  return confirmEmailedLink(page, account.email, since, next);
}

/** Register an isolated attendee and confirm ownership via the e-mailed link. */
export async function registerAttendee(page: Page, email: string, name: string, next = eventPath("/my")) {
  await page.goto(`${eventPath("/login")}?next=${encodeURIComponent(next)}`);
  await page.getByLabel(COPY.login.emailLabel).fill(email);
  await page.getByRole("button", { name: COPY.login.sendLinkButton }).click();
  await page.getByLabel(COPY.login.fullNameLabel).fill(name);
  const since = Date.now();
  await page.getByRole("button", { name: COPY.login.registerButton }).click();
  return confirmEmailedLink(page, email, since, next);
}

/** Platform admin uses the same explicit confirmation and an independent session. */
export async function signInAdmin(page: Page) {
  const email = "admin@techforward.example";
  await page.goto("/admin/login");
  await page.getByLabel(COPY.login.adminEmailLabel).fill(email);
  const since = Date.now();
  await page.getByRole("button", { name: COPY.login.sendLinkButton }).click();
  return confirmEmailedLink(page, email, since, "/admin", "admin");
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

/** Removes all registrations of the currently signed-in (isolated) test attendee. */
export async function clearMyAgenda(page: Page) {
  const res = await page.request.get("/api/me/registrations");
  if (!res.ok()) return;
  const { registrations } = (await res.json()) as { registrations: { sessionId: string }[] };
  for (const { sessionId } of registrations) {
    const del = await page.request.delete(`/api/me/registrations?sessionId=${encodeURIComponent(sessionId)}`);
    expect(del.ok(), `DELETE registration ${sessionId} → ${del.status()}`).toBeTruthy();
  }
}

/** Session card on the agenda or Now & next page, found by its exact title. */
export function sessionCard(page: Page, title: string): Locator {
  return page.getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

/** A small valid PNG (8×8 magenta) that the browser can decode and resize before upload. */
export const TEST_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGN4xFCCFTEMLQkAhDdVgZJenzUAAAAASUVORK5CYII=",
  "base64",
);
