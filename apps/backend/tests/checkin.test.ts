import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { formatTicketCode, parseTicketCode } from "@hacktel/shared";
import { createSeed } from "../src/data/seed";
import { authenticatedCookie } from "./helpers/auth";

let tempDir = "";
let app: typeof import("../src/app").app;
let data: typeof import("../src/data").data;

const login = authenticatedCookie;

describe("ticket format & check-in routes", () => {
  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-checkin-test-"));
    process.env.DATA_DIR = tempDir;
    const mod = await import("../src/app");
    const dataMod = await import("../src/data");
    app = mod.app;
    data = dataMod.data;
  });

  after(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("formats and parses ticket QR payloads, emails, and attendee IDs", () => {
    assert.equal(formatTicketCode("tech-forward", "a-2"), "TF:tech-forward:a-2");
    assert.deepEqual(parseTicketCode("  tf:tech-forward:a-2 "), {
      kind: "ticket",
      eventSlug: "tech-forward",
      attendeeId: "a-2",
    });
    assert.deepEqual(parseTicketCode("TF:broken"), { kind: "invalid" });
    assert.deepEqual(parseTicketCode("TF:tech-forward:"), { kind: "invalid" });
    assert.deepEqual(parseTicketCode("   "), { kind: "invalid" });
    assert.deepEqual(parseTicketCode("alex@guest.example"), {
      kind: "email",
      email: "alex@guest.example",
    });
    assert.deepEqual(parseTicketCode("A-3"), {
      kind: "attendeeId",
      attendeeId: "A-3",
    });
  });

  it("enforces auth, validation, and event isolation on organizer check-in", async () => {
    const unauth = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2" }),
    });
    assert.equal(unauth.status, 401);

    const attendeeCookie = await login("jana@techforward.example");
    const forbidden = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: attendeeCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2" }),
    });
    assert.equal(forbidden.status, 403);

    const organizerCookie = await login("petra@techforward.example");

    const unknownSession = await app.request("/api/sessions/s-does-not-exist/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2" }),
    });
    assert.equal(unknownSession.status, 404);

    const badJson = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: "{not json",
    });
    assert.equal(badJson.status, 400);

    const emptyBody = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({}),
    });
    assert.equal(emptyBody.status, 422);

    const blankTicket = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "   " }),
    });
    assert.equal(blankTicket.status, 422);

    const malformedQr = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:broken" }),
    });
    assert.equal(malformedQr.status, 400);

    const extraColonQr = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2:extra" }),
    });
    assert.equal(extraColonQr.status, 400);

    const wrongEventQr = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:other-event:a-2" }),
    });
    assert.equal(wrongEventQr.status, 400);

    const unknownAttendee = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-9999" }),
    });
    assert.equal(unknownAttendee.status, 404);

    // Cross-event isolation: bare attendeeId from another event must 404 on event 1 session
    const otherEvent = await data.createEvent({
      slug: "other-event-isolation",
      name: "Other Event",
      tagline: "Isolation test",
      description: "Second event for cross-event check-in isolation test",
      start: "2027-06-01T09:00:00+02:00",
      end: "2027-06-01T17:00:00+02:00",
      timezone: "Europe/Bratislava",
      venue: { name: "Other Hall", address: "Bratislava" },
      info: [],
      brandColor: "#2563eb",
      languages: ["EN"],
    });
    const otherAttendee = await data.createAttendee({
      eventId: otherEvent.id,
      email: "cross@other-event.example",
      name: "Cross Event Attendee",
      country: "Slovakia",
      isExternal: false,
      role: "attendee",
    });
    const crossEventBareId = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ attendeeId: otherAttendee.id }),
    });
    assert.equal(crossEventBareId.status, 404);
  });

  it("checks in attendees via ticket QR, uppercase ID, email, waitlist, and self check-in", async () => {
    const organizerCookie = await login("petra@techforward.example");

    // 1. Valid QR ticket check-in
    const first = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2" }),
    });
    assert.equal(first.status, 200);
    const firstBody = (await first.json()) as {
      alreadyCheckedIn: boolean;
      registration: { status: string; attendeeId: string; sessionId: string };
      attendee: Record<string, unknown>;
      session: { stats: { checkedIn: number } };
    };
    assert.equal(firstBody.alreadyCheckedIn, false);
    assert.equal(firstBody.registration.status, "checked_in");
    assert.equal(firstBody.registration.attendeeId, "a-2");
    assert.equal(firstBody.registration.sessionId, "s-6");
    assert.equal("token" in firstBody.attendee, false);
    assert.equal(firstBody.session.stats.checkedIn, 1);

    // 2. Repeat scan is idempotent with alreadyCheckedIn: true
    const repeat = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "TF:tech-forward:a-2" }),
    });
    assert.equal(repeat.status, 200);
    const repeatBody = (await repeat.json()) as {
      alreadyCheckedIn: boolean;
      session: { stats: { checkedIn: number } };
    };
    assert.equal(repeatBody.alreadyCheckedIn, true);
    assert.equal(repeatBody.session.stats.checkedIn, 1);

    // 3. Uppercase bare attendee ID & email lookup
    const byId = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ attendeeId: "A-3" }),
    });
    assert.equal(byId.status, 200);
    const byIdBody = (await byId.json()) as {
      alreadyCheckedIn: boolean;
      attendee: { id: string; email: string };
      session: { stats: { checkedIn: number } };
    };
    assert.equal(byIdBody.alreadyCheckedIn, false);
    assert.equal(byIdBody.attendee.id, "a-3");
    assert.equal(byIdBody.session.stats.checkedIn, 2);

    const byEmail = await app.request("/api/sessions/s-6/checkin/attendee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "alex@guest.example" }),
    });
    assert.equal(byEmail.status, 200);
    const byEmailBody = (await byEmail.json()) as { alreadyCheckedIn: boolean; attendee: { id: string } };
    assert.equal(byEmailBody.alreadyCheckedIn, true);
    assert.equal(byEmailBody.attendee.id, "a-3");

    // 4. Full session: a waitlisted attendee and a walk-in are refused with 409, nothing is written
    const seed = createSeed();
    const waitlisted = seed.registrations.find((r) => r.status === "waitlist");
    assert.ok(waitlisted, "Seed should include at least one waitlisted registration");
    type Stats = { waitlist: number; going: number; checkedIn: number; capacity: number };
    const statsOf = async (sessionId: string) =>
      ((await (await app.request(`/api/sessions/${sessionId}`)).json()) as { session: { stats: Stats } }).session.stats;
    const beforeStats = await statsOf(waitlisted.sessionId);
    assert.ok(beforeStats.going >= beforeStats.capacity, "seeded waitlist session should be full");

    const waitlistCheckin = await app.request(`/api/sessions/${waitlisted.sessionId}/checkin/attendee`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: formatTicketCode("tech-forward", waitlisted.attendeeId) }),
    });
    assert.equal(waitlistCheckin.status, 409);
    const waitlistBody = (await waitlistCheckin.json()) as { error: string; details: { reason: string } };
    assert.equal(waitlistBody.details.reason, "waitlist");
    assert.match(waitlistBody.error, /waitlist/i);

    const fullWalkInByOrganizer = await app.request(`/api/sessions/${waitlisted.sessionId}/checkin/attendee`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: organizerCookie },
      body: JSON.stringify({ ticket: "jana@techforward.example" }),
    });
    assert.equal(fullWalkInByOrganizer.status, 409);
    assert.equal(((await fullWalkInByOrganizer.json()) as { details: { reason: string } }).details.reason, "full");

    const janaCookie = await login("jana@techforward.example");
    const fullSelfWalkIn = await app.request(`/api/sessions/${waitlisted.sessionId}/checkin`, {
      method: "POST",
      headers: { Cookie: janaCookie },
    });
    assert.equal(fullSelfWalkIn.status, 409);
    const fullBody = (await fullSelfWalkIn.json()) as { error: string; details: { reason: string } };
    assert.equal(fullBody.details.reason, "full");
    assert.equal(fullBody.error, "Session is full – no free seats");
    assert.deepEqual(await statsOf(waitlisted.sessionId), beforeStats);
    const janaId = (await data.getAttendeeByEmail(seed.events[0].id, "jana@techforward.example"))!.id;
    assert.ok(!(await data.listRegistrations(janaId)).some((r) => r.sessionId === waitlisted.sessionId));

    // 5. Self check-in on plenary session: 401 unauth, 404 unknown session, 200 & idempotent repeat
    const selfUnauth = await app.request("/api/sessions/s-2/checkin", {
      method: "POST",
    });
    assert.equal(selfUnauth.status, 401);

    const selfUnknown = await app.request("/api/sessions/s-does-not-exist/checkin", {
      method: "POST",
      headers: { Cookie: janaCookie },
    });
    assert.equal(selfUnknown.status, 404);

    const selfCheckIn = await app.request("/api/sessions/s-2/checkin", {
      method: "POST",
      headers: { Cookie: janaCookie },
    });
    assert.equal(selfCheckIn.status, 200);
    const selfBody = (await selfCheckIn.json()) as { registration: { status: string; sessionId: string } };
    assert.equal(selfBody.registration.status, "checked_in");
    assert.equal(selfBody.registration.sessionId, "s-2");

    const selfRepeat = await app.request("/api/sessions/s-2/checkin", {
      method: "POST",
      headers: { Cookie: janaCookie },
    });
    assert.equal(selfRepeat.status, 200);
    const selfRepeatBody = (await selfRepeat.json()) as { registration: { status: string; sessionId: string } };
    assert.equal(selfRepeatBody.registration.status, "checked_in");

    const sessionsRes = await app.request("/api/events/tech-forward/sessions");
    assert.equal(sessionsRes.status, 200);
    const sessionsBody = (await sessionsRes.json()) as {
      sessions: Array<{ id: string; stats: { checkedIn: number } }>;
    };
    const s2 = sessionsBody.sessions.find((s) => s.id === "s-2");
    assert.ok(s2);
    assert.equal(s2.stats.checkedIn, 1);
  });
});
