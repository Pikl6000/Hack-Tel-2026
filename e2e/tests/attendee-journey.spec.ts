import { expect, test } from "@playwright/test";
import { clearMyAgenda, eventPath, pickClockPreset, sessionCard, setClock, signIn, toasts } from "./helpers";

/**
 * The attendee's day, end to end through the UI:
 * sign in → add a session → see and resolve a conflict → check in → leave feedback.
 * Uses two parallel 10:30 breakouts from the seed.
 */
const TALK = "From LLM prototype to production"; // 10:30–11:15, Main Stage
const PARALLEL = "Platform engineering developers actually love"; // 10:30–11:15, Room Alpha

test("attendee: sign in, build an agenda, check in and leave feedback", async ({ page }) => {
  await test.step("sign in with the demo attendee", async () => {
    // A week before the event: nothing is live yet, every breakout can be added.
    await setClock(page, "2027-05-05T08:00:00+02:00");
    await signIn(page, "attendee");
    await clearMyAgenda(page);
  });

  await test.step("add a session to my agenda", async () => {
    await page.goto(eventPath("/agenda"));
    const talk = sessionCard(page, TALK);
    await talk.getByRole("button", { name: "Add to my agenda" }).click();
    await expect(toasts(page).filter({ hasText: "Added to your agenda" })).toBeVisible();
    await expect(talk.getByRole("button", { name: "In my agenda — remove" })).toBeVisible();
  });

  await test.step("a parallel session warns about the conflict", async () => {
    const parallel = sessionCard(page, PARALLEL);
    await expect(parallel.getByRole("status")).toContainText(`Overlaps with ‘${TALK}’`);
    await parallel.getByRole("button", { name: "Add to my agenda" }).click();
    await expect(toasts(page).filter({ hasText: `Overlaps with ‘${TALK}’` })).toBeVisible();
    await expect(parallel.getByRole("button", { name: "In my agenda — remove" })).toBeVisible();

    await page.goto(eventPath("/my"));
    await expect(page.getByText("2 sessions picked")).toBeVisible();
    await expect(page.getByText(/^Overlaps\b/)).toHaveCount(2);
  });

  await test.step("resolve the conflict by removing the parallel session", async () => {
    await page.goto(eventPath("/agenda"));
    const parallel = sessionCard(page, PARALLEL);
    await parallel.getByRole("button", { name: "In my agenda — remove" }).click();
    await expect(toasts(page).filter({ hasText: "Removed from your agenda" })).toBeVisible();
    await expect(parallel.getByRole("button", { name: "Add to my agenda" })).toBeVisible();

    await page.goto(eventPath("/my"));
    await expect(page.getByText("1 session picked")).toBeVisible();
    await expect(page.getByText(/^Overlaps\b/)).toHaveCount(0);
  });

  await test.step("check in while the session is live (demo clock 10:40)", async () => {
    await page.goto(eventPath("/now"));
    await pickClockPreset(page, "10:40");

    await page.goto(eventPath("/my"));
    await page.getByRole("link", { name: new RegExp(TALK) }).click();
    await expect(page.getByRole("heading", { level: 1, name: TALK })).toBeVisible();
    await expect(page.getByText("Live now")).toBeVisible();

    await page.getByRole("button", { name: "Check in", exact: true }).click();
    await expect(toasts(page).filter({ hasText: "Checked in — enjoy the session!" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Checked in" })).toBeDisabled();

    await page.goto(eventPath("/my"));
    await expect(page.getByText("✓ Checked in")).toBeVisible();
  });

  await test.step("rate the session after it ended (demo clock 13:20)", async () => {
    await page.goto(eventPath("/now"));
    await pickClockPreset(page, "13:20");

    await page.goto(eventPath("/my"));
    await page.getByRole("link", { name: new RegExp(TALK) }).click();
    const feedback = page.locator("#feedback");
    await expect(feedback.getByRole("heading", { name: "How was it?" })).toBeVisible();

    await feedback.getByRole("radio", { name: "5 stars" }).click();
    await expect(feedback.getByText("5 of 5 · Excellent")).toBeVisible();
    await feedback.getByLabel(/Anything to add/).fill("E2E: great talk, clear examples.");
    await feedback.getByRole("button", { name: "Send feedback" }).click();
    await expect(feedback.getByRole("status")).toContainText("Thanks — feedback sent");
  });
});
