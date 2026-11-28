import { expect, test } from "@playwright/test";
import { COPY } from "./copy";
import { clearMyAgenda, DEMO, eventPath, pickClockPreset, registerAttendee, sessionCard, setClock, SLUG, toasts } from "./helpers";

/**
 * The attendee's day, end to end through the UI:
 * register/sign in → add a session → see and resolve a conflict →
 * live navigation & slides → check in → leave feedback (verified via server read).
 * Uses two parallel 10:30 breakouts from the seed.
 */
const TALK = "From LLM prototype to production"; // 10:30–11:15, Main Stage (has seeded slides)
const PARALLEL = "Platform engineering developers actually love"; // 10:30–11:15, Room Alpha

test("attendee: sign in, build an agenda, check in and leave feedback", async ({ page, browser }, testInfo) => {
  const runId = `${testInfo.project.name}-${Date.now()}-${testInfo.retry}`;
  const attendeeEmail = `e2e-${runId}@techforward.example`;
  const feedbackComment = `E2E: great talk, clear examples (${runId}).`;
  let talkSessionId = "";

  try {
    await test.step("register and sign in an isolated attendee", async () => {
      // A week before the event: nothing is live yet, every breakout can be added.
      await setClock(page, "2027-05-05T08:00:00+02:00");
      await registerAttendee(page, attendeeEmail, "E2E Attendee");
    });

    await test.step("add a session to my agenda", async () => {
      await page.goto(eventPath("/agenda"));
      const talk = sessionCard(page, TALK);
      await talk.getByRole("button", { name: COPY.agenda.addButton }).click();
      await expect(toasts(page).filter({ hasText: COPY.agenda.addedToast })).toBeVisible();
      await expect(talk.getByRole("button", { name: COPY.agenda.removeButton })).toBeVisible();
    });

    await test.step("a parallel session warns about the conflict", async () => {
      const parallel = sessionCard(page, PARALLEL);
      await expect(parallel.getByRole("status")).toContainText(COPY.agenda.overlapsWith(TALK));
      await parallel.getByRole("button", { name: COPY.agenda.addButton }).click();
      await expect(toasts(page).filter({ hasText: COPY.agenda.overlapsWith(TALK) })).toBeVisible();
      await expect(parallel.getByRole("button", { name: COPY.agenda.removeButton })).toBeVisible();

      await page.goto(eventPath("/my"));
      await expect(page.getByText(COPY.myDay.pickedCount(2))).toBeVisible();
      await expect(page.getByText(COPY.myDay.overlapsBadge)).toHaveCount(2);
    });

    await test.step("resolve the conflict by removing the parallel session", async () => {
      await page.goto(eventPath("/agenda"));
      const parallel = sessionCard(page, PARALLEL);
      await parallel.getByRole("button", { name: COPY.agenda.removeButton }).click();
      await expect(toasts(page).filter({ hasText: COPY.agenda.removedToast })).toBeVisible();
      await expect(parallel.getByRole("button", { name: COPY.agenda.addButton })).toBeVisible();

      await page.goto(eventPath("/my"));
      await expect(page.getByText(COPY.myDay.pickedCount(1))).toBeVisible();
      await expect(page.getByText(COPY.myDay.overlapsBadge)).toHaveCount(0);
    });

    await test.step("live navigation & check in while the session is live (demo clock 10:40)", async () => {
      await page.goto(eventPath("/now"));
      await pickClockPreset(page, "10:40");

      await expect(page.getByRole("heading", { level: 2, name: COPY.now.happeningNowHeading })).toBeVisible();
      await expect(sessionCard(page, TALK)).toContainText(COPY.now.inMyAgendaBadge);
      await expect(sessionCard(page, PARALLEL)).toBeVisible();

      await page.goto(eventPath("/my"));
      await page.getByRole("link", { name: new RegExp(TALK) }).click();
      await expect(page.getByRole("heading", { level: 1, name: TALK })).toBeVisible();
      await expect(page.getByText(COPY.session.liveNow)).toBeVisible();

      const match = new URL(page.url()).pathname.match(/\/sessions\/([^/]+)$/);
      expect(match, `Expected session URL, got ${page.url()}`).toBeTruthy();
      talkSessionId = match![1];

      // Event materials: session slides link points to a reachable PDF.
      const materials = page.locator("section").filter({
        has: page.getByRole("heading", { level: 2, name: COPY.session.materialsHeading }),
      });
      const slidesHref = await materials.getByRole("link", { name: COPY.session.slidesLink }).getAttribute("href");
      expect(slidesHref).toBeTruthy();
      const slidesRes = await page.request.get(slidesHref!);
      expect(slidesRes.status(), `GET ${slidesHref}`).toBe(200);
      expect(slidesRes.headers()["content-type"]).toContain("application/pdf");

      await page.getByRole("button", { name: COPY.session.checkInButton, exact: true }).click();
      await expect(toasts(page).filter({ hasText: COPY.session.checkedInToast })).toBeVisible();
      await expect(page.getByRole("button", { name: COPY.session.checkedInButton })).toBeDisabled();

      await page.goto(eventPath("/my"));
      await expect(page.getByText(COPY.myDay.checkedInBadge)).toBeVisible();
    });

    await test.step("rate the session after it ended and verify server persistence (demo clock 13:20)", async () => {
      await page.goto(eventPath("/now"));
      await pickClockPreset(page, "13:20");

      await page.goto(eventPath("/my"));
      await page.getByRole("link", { name: new RegExp(TALK) }).click();
      const feedback = page.locator("#feedback");
      await expect(feedback.getByRole("heading", { name: COPY.session.feedbackHeading })).toBeVisible();

      await feedback.getByRole("radio", { name: COPY.session.ratingStars(5) }).click();
      await expect(feedback.getByText(COPY.session.ratingFiveSummary)).toBeVisible();
      await feedback.getByLabel(COPY.session.commentLabel).fill(feedbackComment);
      await feedback.getByRole("button", { name: COPY.session.sendFeedbackButton }).click();
      await expect(feedback.getByRole("status")).toContainText(COPY.session.feedbackSentStatus);

      // Independent server read as organizer to prove the feedback was persisted, not just acknowledged client-side.
      const orgContext = await browser.newContext();
      try {
        const loginRes = await orgContext.request.post("/api/auth/login", {
          data: { email: DEMO.organizer.email, eventSlug: SLUG },
        });
        expect(loginRes.ok(), `Organizer login → ${loginRes.status()}`).toBeTruthy();

        const fbRes = await orgContext.request.get(`/api/sessions/${encodeURIComponent(talkSessionId)}/feedback`);
        expect(fbRes.ok(), `GET feedback summary → ${fbRes.status()}`).toBeTruthy();
        const summary = (await fbRes.json()) as {
          count: number;
          comments: { rating: number; comment: string }[];
        };
        expect(summary.count).toBeGreaterThanOrEqual(1);
        expect(summary.comments).toEqual(
          expect.arrayContaining([expect.objectContaining({ rating: 5, comment: feedbackComment })]),
        );
      } finally {
        await orgContext.close();
      }
    });
  } finally {
    // Release the isolated test attendee's seats so session capacity counts stay clean.
    await clearMyAgenda(page);
  }
});
