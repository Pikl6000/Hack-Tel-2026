import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { MockStore } from "../src/data/mock-store";

const EVENT_ID = "ev-techforward-2027";
const t = (hhmm: string) => `2027-05-12T${hhmm}:00+02:00`;

describe("MockStore domain rules (capacity, waitlist, FIFO promotion, conflicts, plenary, check-in)", () => {
  let tempDir = "";
  let store: MockStore;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-domain-rules-"));
    store = new MockStore(tempDir);
  });

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  async function createAttendee(slug: string) {
    return store.createAttendee({
      eventId: EVENT_ID,
      email: `${slug}@guest.example`,
      name: slug,
      country: "Slovakia",
      isExternal: true,
      role: "attendee",
    });
  }

  async function createBreakout(opts: {
    title?: string;
    roomCapacity?: number;
    sessionCapacity?: number;
    start?: string;
    end?: string;
    plenary?: boolean;
  } = {}) {
    const room = await store.createRoom({
      eventId: EVENT_ID,
      name: `Room ${opts.title ?? "Test"}`,
      capacity: opts.roomCapacity ?? 10,
    });
    const session = await store.createSession({
      eventId: EVENT_ID,
      title: opts.title ?? "Domain Rule Talk",
      description: "",
      type: "talk",
      start: opts.start ?? t("17:00"),
      end: opts.end ?? t("17:45"),
      roomId: room.id,
      capacity: opts.sessionCapacity,
      speakerIds: [],
      language: "EN",
      plenary: opts.plenary ?? false,
    });
    return { room, session };
  }

  it("enforces session capacity override and room capacity fallback, placing overflow on waitlist", async () => {
    const { session: cappedSession } = await createBreakout({
      title: "Workshop",
      roomCapacity: 20,
      sessionCapacity: 2,
    });
    assert.equal(cappedSession.stats.capacity, 2, "session capacity overrides room capacity");

    const { session: roomFallbackSession } = await createBreakout({
      title: "Room-bound Talk",
      roomCapacity: 1,
    });
    assert.equal(roomFallbackSession.stats.capacity, 1, "falls back to room capacity when session capacity is unset");

    const [u1, u2, u3] = await Promise.all([createAttendee("u1"), createAttendee("u2"), createAttendee("u3")]);

    const r1 = await store.register(u1.id, cappedSession.id);
    const r2 = await store.register(u2.id, cappedSession.id);
    const r3 = await store.register(u3.id, cappedSession.id);

    assert.equal(r1.ok && r1.registration.status, "going");
    assert.equal(r2.ok && r2.registration.status, "going");
    assert.equal(r3.ok && r3.registration.status, "waitlist");

    // Re-registering the same attendee is idempotent and does not inflate counts.
    const duplicate = await store.register(u1.id, cappedSession.id);
    assert.equal(duplicate.ok, true);
    if (duplicate.ok && r1.ok) {
      assert.equal(duplicate.registration.id, r1.registration.id);
      assert.equal(duplicate.registration.status, "going");
    }

    const updated = await store.getSession(cappedSession.id);
    assert.deepEqual(updated?.stats, { going: 2, waitlist: 1, checkedIn: 0, capacity: 2 });

    // Unknown session returns not_found.
    const missing = await store.register(u1.id, "s-nonexistent");
    assert.deepEqual(missing, { ok: false, reason: "not_found" });
  });

  it("unregister promotes the earliest waitlisted attendee (FIFO) and leaves full sessions full", async () => {
    const { session } = await createBreakout({ title: "FIFO", roomCapacity: 10, sessionCapacity: 2 });
    const [goingA, goingB, wait1, wait2] = await Promise.all([
      createAttendee("going-a"),
      createAttendee("going-b"),
      createAttendee("wait-1"),
      createAttendee("wait-2"),
    ]);

    assert.equal((await store.register(goingA.id, session.id)).ok, true);
    assert.equal((await store.register(goingB.id, session.id)).ok, true);

    const w1 = await store.register(wait1.id, session.id);
    // Ensure strictly ordered timestamps for deterministic FIFO check even within the same millisecond.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const w2 = await store.register(wait2.id, session.id);
    assert.equal(w1.ok && w1.registration.status, "waitlist");
    assert.equal(w2.ok && w2.registration.status, "waitlist");

    // 1. Unregistering a waitlisted user promotes nobody and keeps the session full.
    const waitExtra = await createAttendee("wait-extra");
    const wExtra = await store.register(waitExtra.id, session.id);
    assert.equal(wExtra.ok && wExtra.registration.status, "waitlist");

    await store.unregister(waitExtra.id, session.id);
    let current = await store.getSession(session.id);
    assert.deepEqual(current?.stats, { going: 2, waitlist: 2, checkedIn: 0, capacity: 2 });
    assert.equal((await store.listRegistrations(wait1.id))[0]?.status, "waitlist");
    assert.equal((await store.listRegistrations(wait2.id))[0]?.status, "waitlist");

    // 2. Unregistering a going attendee promotes wait1 (FIFO), while wait2 stays on waitlist.
    await store.unregister(goingA.id, session.id);
    current = await store.getSession(session.id);
    assert.deepEqual(current?.stats, { going: 2, waitlist: 1, checkedIn: 0, capacity: 2 });
    assert.equal((await store.listRegistrations(goingA.id)).length, 0);
    assert.equal((await store.listRegistrations(wait1.id))[0]?.status, "going");
    assert.equal((await store.listRegistrations(wait2.id))[0]?.status, "waitlist");

    const notes = await store.listNotifications(wait1.id);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].type, "waitlist_promoted");
    assert.equal(notes[0].sessionId, session.id);
    assert.equal((await store.listNotifications(wait2.id)).length, 0);

    // 3. Checked-in attendee also holds a seat; unregistering them promotes the next waitlisted attendee.
    await store.checkIn(goingB.id, session.id);
    await store.unregister(goingB.id, session.id);
    current = await store.getSession(session.id);
    assert.deepEqual(current?.stats, { going: 2, waitlist: 0, checkedIn: 0, capacity: 2 });
    assert.equal((await store.listRegistrations(wait2.id))[0]?.status, "going");
  });

  it("detects overlapping schedule conflicts while allowing back-to-back sessions", async () => {
    const attendee = await createAttendee("conflict-tester");
    const { session: longWorkshop } = await createBreakout({
      title: "Long Workshop",
      start: t("10:30"),
      end: t("12:15"),
    });
    const { session: overlappingTalk } = await createBreakout({
      title: "Overlapping Talk",
      start: t("11:30"),
      end: t("12:15"),
    });
    const { session: backToBackTalk } = await createBreakout({
      title: "Back-to-Back Talk",
      start: t("12:15"),
      end: t("13:00"),
    });

    const first = await store.register(attendee.id, longWorkshop.id);
    assert.equal(first.ok, true);
    if (first.ok) assert.deepEqual(first.conflicts, []);

    const adjacent = await store.register(attendee.id, backToBackTalk.id);
    assert.equal(adjacent.ok, true);
    if (adjacent.ok) assert.deepEqual(adjacent.conflicts, [], "touching boundaries (end === start) do not conflict");

    const clashing = await store.register(attendee.id, overlappingTalk.id);
    assert.equal(clashing.ok, true, "overlapping registration is still saved with a conflict warning");
    if (clashing.ok) {
      assert.deepEqual(
        clashing.conflicts.map((s) => s.id),
        [longWorkshop.id],
      );
    }

    // Once the workshop is dropped, re-checking registration reports no conflicts.
    await store.unregister(attendee.id, longWorkshop.id);
    const recheck = await store.register(attendee.id, overlappingTalk.id);
    assert.equal(recheck.ok, true);
    if (recheck.ok) assert.deepEqual(recheck.conflicts, []);
  });

  it("enforces plenary rules: plenary sessions reject registration/waitlist and never cause seat conflicts", async () => {
    const attendee = await createAttendee("plenary-tester");
    const { session: plenarySession } = await createBreakout({
      title: "Main Keynote",
      roomCapacity: 1,
      start: t("09:00"),
      end: t("10:00"),
      plenary: true,
    });
    const { session: parallelBreakout } = await createBreakout({
      title: "Side Session",
      roomCapacity: 5,
      start: t("09:15"),
      end: t("09:45"),
      plenary: false,
    });

    // Plenary sessions cannot be registered for or waitlisted.
    const plenaryAttempt = await store.register(attendee.id, plenarySession.id);
    assert.deepEqual(plenaryAttempt, { ok: false, reason: "plenary" });
    assert.equal((await store.listRegistrations(attendee.id)).length, 0);

    // Seeded plenary keynote s-2 also rejects registration.
    assert.deepEqual(await store.register("a-2", "s-2"), { ok: false, reason: "plenary" });

    // Even if multiple attendees walk-in check-in to a plenary session beyond room capacity,
    // no waitlist is created and overlapping breakout registrations do not conflict with plenaries
    // unless explicitly checked in.
    const other = await createAttendee("plenary-other");
    const plenaryCheckIn = await store.checkIn(other.id, plenarySession.id);
    assert.equal(plenaryCheckIn.ok && plenaryCheckIn.registration.status, "checked_in");
    const statsAfterWalkIn = (await store.getSession(plenarySession.id))?.stats;
    assert.equal(statsAfterWalkIn?.waitlist, 0);

    const breakoutReg = await store.register(attendee.id, parallelBreakout.id);
    assert.equal(breakoutReg.ok, true);
    if (breakoutReg.ok) {
      assert.deepEqual(breakoutReg.conflicts, [], "unregistered plenary session does not count as a registration conflict");
    }
  });

  it("checks in registered attendees idempotently and lets walk-ins / waitlist in only while a seat is free", async () => {
    const { session } = await createBreakout({ title: "Check-in Room", sessionCapacity: 2 });
    const [goingUser, waitlistUser, walkInUser, lateUser] = await Promise.all([
      createAttendee("ci-going"),
      createAttendee("ci-wait"),
      createAttendee("ci-walkin"),
      createAttendee("ci-late"),
    ]);

    assert.equal((await store.register(goingUser.id, session.id)).ok, true);

    // Going -> checked_in keeps going count and increments checkedIn.
    const checkedGoing = await store.checkIn(goingUser.id, session.id);
    assert.equal(checkedGoing.ok && checkedGoing.registration.status, "checked_in");
    assert.deepEqual((await store.getSession(session.id))?.stats, { going: 1, waitlist: 0, checkedIn: 1, capacity: 2 });

    // Repeat check-in is idempotent.
    const repeat = await store.checkIn(goingUser.id, session.id);
    assert.equal(repeat.ok && repeat.registration.id, checkedGoing.ok && checkedGoing.registration.id);
    assert.equal((await store.listRegistrations(goingUser.id)).length, 1);

    // Walk-in with a free seat gets a checked_in registration that takes the seat.
    const checkedWalkIn = await store.checkIn(walkInUser.id, session.id);
    assert.equal(checkedWalkIn.ok && checkedWalkIn.registration.status, "checked_in");
    assert.deepEqual((await store.getSession(session.id))?.stats, { going: 2, waitlist: 0, checkedIn: 2, capacity: 2 });

    // Session is now full: a waitlisted attendee and a new walk-in are refused, nothing is written.
    const w = await store.register(waitlistUser.id, session.id);
    assert.equal(w.ok && w.registration.status, "waitlist");
    assert.deepEqual(await store.checkIn(waitlistUser.id, session.id), { ok: false, reason: "waitlist" });
    assert.deepEqual(await store.checkIn(lateUser.id, session.id), { ok: false, reason: "full" });
    assert.equal((await store.listRegistrations(lateUser.id)).length, 0);
    assert.equal((await store.listRegistrations(waitlistUser.id))[0]?.status, "waitlist");
    assert.deepEqual((await store.getSession(session.id))?.stats, { going: 2, waitlist: 1, checkedIn: 2, capacity: 2 });

    // Once a seat frees up, the waitlisted attendee is promoted and can check in.
    await store.unregister(walkInUser.id, session.id);
    const checkedWaitlist = await store.checkIn(waitlistUser.id, session.id);
    assert.equal(checkedWaitlist.ok && checkedWaitlist.registration.status, "checked_in");
    assert.deepEqual((await store.getSession(session.id))?.stats, { going: 2, waitlist: 0, checkedIn: 2, capacity: 2 });

    // Non-existent session.
    assert.deepEqual(await store.checkIn(walkInUser.id, "s-missing"), { ok: false, reason: "not_found" });
  });

  it("lets a waitlisted attendee check in when the organizer adds seats", async () => {
    const { session } = await createBreakout({ title: "Growing Room", sessionCapacity: 1 });
    const [a, b] = await Promise.all([createAttendee("ci-grow-a"), createAttendee("ci-grow-b")]);
    await store.register(a.id, session.id);
    const wb = await store.register(b.id, session.id);
    assert.equal(wb.ok && wb.registration.status, "waitlist");
    assert.deepEqual(await store.checkIn(b.id, session.id), { ok: false, reason: "waitlist" });

    const { id: _id, eventId: _eventId, stats: _stats, ...fields } = session;
    await store.updateSession(session.id, { ...fields, capacity: 2 });
    const checked = await store.checkIn(b.id, session.id);
    assert.equal(checked.ok && checked.registration.status, "checked_in");
    assert.deepEqual((await store.getSession(session.id))?.stats, { going: 2, waitlist: 0, checkedIn: 1, capacity: 2 });
  });
});
