import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";

// Fresh seeded store per test run, never the dev data.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-notifications-test-"));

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
const as = (cookie: string, method = "GET"): RequestInit => ({ method, headers: { cookie } });

async function login(email: string) {
  const res = await app.request(`${BASE}/auth/login`, json("POST", { email, eventSlug: "tech-forward" }));
  assert.equal(res.status, 200, `login ${email}`);
  return res.headers.get("set-cookie")!.split(";")[0];
}

const call = async (path: string, init: RequestInit = {}) => {
  const res = await app.request(`${BASE}${path}`, init);
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

const t = (hhmm: string) => `2027-05-12T${hhmm}:00+02:00`;

/** A 1-seat breakout session in its own room. */
async function smallSession(petra: string, roomName: string, start: string, end: string) {
  const room = await call("/events/tech-forward/rooms", json("POST", { name: roomName, capacity: 5 }, petra));
  assert.equal(room.status, 201);
  const fields = { title: `${roomName} talk`, type: "talk", start: t(start), end: t(end), roomId: room.body.room.id, capacity: 1 };
  const session = await call("/events/tech-forward/sessions", json("POST", fields, petra));
  assert.equal(session.status, 201);
  return { sessionId: session.body.session.id as string, fields };
}

const register = (cookie: string, sessionId: string) => call("/me/registrations", json("POST", { sessionId }, cookie));
const unregister = (cookie: string, sessionId: string) => call(`/me/registrations?sessionId=${sessionId}`, as(cookie, "DELETE"));
const inbox = async (cookie: string) => {
  const res = await call("/me/notifications", as(cookie));
  assert.equal(res.status, 200);
  return res.body.notifications as { id: string; type: string; session: { id: string; title: string } }[];
};

test("notifications need a signed-in attendee", async () => {
  assert.equal((await call("/me/notifications")).status, 401);
  assert.equal((await call("/me/notifications/nt-x/dismiss", { method: "POST" })).status, 401);
});

test("first person on the waitlist is notified when a seat opens, and can close it for good", async () => {
  const petra = await login("petra@techforward.example");
  const jana = await login("jana@techforward.example");
  const alex = await login("alex@guest.example");
  const { sessionId } = await smallSession(petra, "Notify Room", "17:00", "17:30");

  assert.equal((await register(jana, sessionId)).body.registration.status, "going");
  assert.equal((await register(alex, sessionId)).body.registration.status, "waitlist");
  assert.deepEqual(await inbox(alex), [], "nothing while still waiting");

  assert.equal((await unregister(jana, sessionId)).status, 200);

  const [note, ...rest] = await inbox(alex);
  assert.equal(rest.length, 0);
  assert.equal(note.type, "waitlist_promoted");
  assert.equal(note.session.id, sessionId);
  assert.equal(note.session.title, "Notify Room talk");
  assert.deepEqual(await inbox(jana), [], "the person who left gets nothing");

  // Only the owner can close it.
  assert.equal((await call(`/me/notifications/${note.id}/dismiss`, as(jana, "POST"))).status, 404);
  assert.equal((await call("/me/notifications/nt-missing/dismiss", as(alex, "POST"))).status, 404);
  assert.equal((await inbox(alex)).length, 1);

  assert.equal((await call(`/me/notifications/${note.id}/dismiss`, as(alex, "POST"))).status, 200);
  assert.deepEqual(await inbox(alex), [], "a closed notification never comes back");
  assert.equal((await call(`/me/notifications/${note.id}/dismiss`, as(alex, "POST"))).status, 200, "closing twice is fine");
});

test("more seats from the program editor also notify, and the note disappears once the seat is given up", async () => {
  const petra = await login("petra@techforward.example");
  const jana = await login("jana@techforward.example");
  const alex = await login("alex@guest.example");
  const { sessionId, fields } = await smallSession(petra, "Grow Room", "17:00", "17:30");

  await register(jana, sessionId);
  assert.equal((await register(alex, sessionId)).body.registration.status, "waitlist");

  const grown = await call(`/events/tech-forward/sessions/${sessionId}`, json("PUT", { ...fields, capacity: 2 }, petra));
  assert.equal(grown.status, 200);
  assert.deepEqual((await inbox(alex)).map((n) => n.session.id), [sessionId]);

  await unregister(alex, sessionId);
  assert.deepEqual(await inbox(alex), [], "not shown once the seat is no longer theirs");
});
