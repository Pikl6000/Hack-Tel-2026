import { expect, test } from "@playwright/test";
import { COPY } from "./copy";
import { clearMyAgenda, eventPath, registerAttendee, setClock, signInAdmin } from "./helpers";

test("e-mailed link returns to a room-door QR and cannot be reused", async ({ page }, testInfo) => {
  const email = `e2e-door-${testInfo.project.name}-${Date.now()}@guest.example`;
  await setClock(page, "2027-05-12T10:40:00+02:00");
  try {
    const link = await registerAttendee(page, email, "Door Guest", eventPath("/sessions/s-5?checkin=1"));
    await expect(page.getByText("Your attendance has been recorded via room-door QR.")).toBeVisible();
    const res = await page.request.get("/api/me/registrations");
    const { registrations } = await res.json();
    expect(registrations).toEqual(expect.arrayContaining([expect.objectContaining({ sessionId: "s-5", status: "checked_in" })]));
    await page.goto(link);
    await page.getByRole("button", { name: COPY.login.confirmButton, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: COPY.login.usedLinkError })).toBeVisible();
  } finally {
    await clearMyAgenda(page);
  }
});

test("admin must confirm an e-mailed link and receives only an admin session", async ({ page }) => {
  const link = await signInAdmin(page);
  const { admin } = await (await page.request.get("/api/admin/me")).json();
  expect(admin.email).toBe("admin@techforward.example");
  expect((await (await page.request.get("/api/me")).json()).attendee).toBeNull();
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === "ba_admin")?.httpOnly).toBe(true);
  expect(cookies.some((cookie) => cookie.name === "ba_session")).toBe(false);
  await page.goto(link);
  await page.getByRole("button", { name: COPY.login.confirmButton, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: COPY.login.usedLinkError })).toBeVisible();
});
