import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";

// Fresh seeded store per test run, never the dev data.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-editor-test-"));

let app: Hono;
before(async () => {
  ({ app } = await import("../src/app"));
});

const BASE = "http://test/api";
const json = (method: string, body: unknown, cookie?: string): RequestInit => ({
  method,
  headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

async function login(email: string, name = email.split("@")[0]) {
  // Editor tests seed their session directly; authentication has its own integration suite.
  const { data } = await import("../src/data");
  const { hashToken, newToken } = await import("../src/lib/tokens");
  const event = (await data.getEvent("tech-forward"))!;
  const person = await data.getAttendeeByEmail(event.id, email) ?? await data.createAttendee({
    eventId: event.id, email, name, country: "Slovakia", isExternal: true, role: "attendee",
  });
  const token = newToken();
  const now = process.env.DEMO_NOW ? Date.parse(process.env.DEMO_NOW) : Date.now();
  await data.createAuthSession({ kind: "attendee", id: person.id, hash: hashToken(token), expiresAt: now + 86400_000 }, now);
  return `ba_session=${token}`;
}

const call = async (path: string, init: RequestInit) => {
  const res = await app.request(`${BASE}${path}`, init);
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

const t = (hhmm: string) => `2027-05-12T${hhmm}:00+02:00`;

/** A room with `capacity` seats and one breakout session in it, 17:00–17:30. */
async function setup(petra: string, roomName: string, capacity: number, sessionCapacity?: number) {
  const room = await call("/events/tech-forward/rooms", json("POST", { name: roomName, capacity }, petra));
  assert.equal(room.status, 201);
  const fields = { title: `${roomName} talk`, type: "talk", start: t("17:00"), end: t("17:30"), roomId: room.body.room.id, capacity: sessionCapacity ?? null };
  const session = await call("/events/tech-forward/sessions", json("POST", fields, petra));
  assert.equal(session.status, 201);
  return { roomId: room.body.room.id as string, sessionId: session.body.session.id as string, fields };
}

const register = (cookie: string, sessionId: string) => call("/me/registrations", json("POST", { sessionId }, cookie));

test("capacity cannot drop below the seats already booked", async () => {
  const petra = await login("petra@techforward.example");
  const { roomId, sessionId, fields } = await setup(petra, "Small A", 2);
  for (const who of ["cap-a@guest.example", "cap-b@guest.example"])
    assert.equal((await register(await login(who), sessionId)).body.registration.status, "going");

  // Own limit below 2 booked seats.
  const own = await call(`/events/tech-forward/sessions/${sessionId}`, json("PUT", { ...fields, capacity: 1 }, petra));
  assert.equal(own.status, 409);
  assert.equal(own.body.details[0].code, "below_booked");

  // Inherited limit: shrinking the room the session uses.
  const room = await call(`/events/tech-forward/rooms/${roomId}`, json("PUT", { name: "Small A", capacity: 1 }, petra));
  assert.equal(room.status, 409);
  assert.match(room.body.error, /2 booked/);

  // Keeping enough seats still works.
  assert.equal((await call(`/events/tech-forward/sessions/${sessionId}`, json("PUT", { ...fields, capacity: 2 }, petra))).status, 200);
});

test("more seats move the waitlist up before newcomers", async () => {
  const petra = await login("petra@techforward.example");
  const { sessionId, fields } = await setup(petra, "Small B", 3, 1);
  const a = await login("wl-a@guest.example");
  const b = await login("wl-b@guest.example");
  assert.equal((await register(a, sessionId)).body.registration.status, "going");
  assert.equal((await register(b, sessionId)).body.registration.status, "waitlist");

  const updated = await call(`/events/tech-forward/sessions/${sessionId}`, json("PUT", { ...fields, capacity: 2 }, petra));
  assert.equal(updated.status, 200);
  assert.deepEqual(
    { going: updated.body.session.stats.going, waitlist: updated.body.session.stats.waitlist },
    { going: 2, waitlist: 0 },
  );
  const bRegs = await call("/me/registrations", { headers: { cookie: b } });
  assert.equal(bRegs.body.registrations.find((r: { sessionId: string }) => r.sessionId === sessionId).status, "going");
  // The next person now waits.
  assert.equal((await register(await login("wl-c@guest.example"), sessionId)).body.registration.status, "waitlist");
});

test("a bigger room moves the waitlist of sessions that use its capacity", async () => {
  const petra = await login("petra@techforward.example");
  const { roomId, sessionId } = await setup(petra, "Small C", 1);
  await register(await login("room-a@guest.example"), sessionId);
  assert.equal((await register(await login("room-b@guest.example"), sessionId)).body.registration.status, "waitlist");
  assert.equal((await call(`/events/tech-forward/rooms/${roomId}`, json("PUT", { name: "Small C", capacity: 2 }, petra))).status, 200);
  const s = await call(`/sessions/${sessionId}`, {});
  assert.deepEqual([s.body.session.stats.going, s.body.session.stats.waitlist], [2, 0]);
});

test("times are stored in the event's offset, so agenda conflicts still work", async () => {
  const petra = await login("petra@techforward.example");
  const roomA = (await call("/events/tech-forward/rooms", json("POST", { name: "Zone A", capacity: 10 }, petra))).body.room.id;
  const roomB = (await call("/events/tech-forward/rooms", json("POST", { name: "Zone B", capacity: 10 }, petra))).body.room.id;
  const a = await call("/events/tech-forward/sessions", json("POST", { title: "Local", type: "talk", start: t("10:00"), end: t("11:00"), roomId: roomA }, petra));
  // 08:30Z–09:30Z = 10:30–11:30 in Bratislava (CEST).
  const b = await call(
    "/events/tech-forward/sessions",
    json("POST", { title: "UTC", type: "talk", start: "2027-05-12T08:30:00Z", end: "2027-05-12T09:30:00Z", roomId: roomB }, petra),
  );
  assert.equal(b.status, 201);
  assert.equal(b.body.session.start, t("10:30"));
  assert.equal(b.body.session.end, t("11:30"));

  const jo = await login("zone@guest.example");
  await register(jo, a.body.session.id);
  const second = await register(jo, b.body.session.id);
  assert.deepEqual(
    second.body.conflicts.map((s: { id: string }) => s.id),
    [a.body.session.id],
  );
});
