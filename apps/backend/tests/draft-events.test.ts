import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import type { EventConfig } from "@hacktel/shared";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-draft-events-test-"));
process.env.DATA_DIR = dir;
process.env.GEOCODER_URL = "off";

let app: Hono;
let adminCookie: string;
let otherOrganizerCookie: string;
let draftOrganizerCookie: string;
let draftAttendeeCookie: string;
let draftAttendeeToken: string;
let draftOrganizerToken: string;
let draftEvent: EventConfig;
let draftSessionId: string;

async function issueCookie(identity: { kind: "attendee" | "admin"; id: string }): Promise<string> {
  const { issueSession } = await import("../src/lib/magic-link");
  const fixture = new Hono().post("/", async (c) => {
    await issueSession(c, identity);
    return c.json({ ok: true });
  });
  const res = await fixture.request("http://fixture/", { method: "POST" });
  return res.headers.get("set-cookie")!.split(";")[0];
}

before(async () => {
  ({ app } = await import("../src/app"));
  const { data } = await import("../src/data");
  adminCookie = await issueCookie({ kind: "admin", id: "adm-1" });

  const seeded = (await data.getEvent("tech-forward"))!;
  const petra = (await data.getAttendeeByEmail(seeded.id, "petra@techforward.example"))!;
  otherOrganizerCookie = await issueCookie({ kind: "attendee", id: petra.id });

  draftEvent = await data.createEvent({
    slug: "secret-summit",
    name: "Secret Summit",
    tagline: "Not public yet",
    description: "Draft event for tests",
    start: "2027-07-10T09:00:00+02:00",
    end: "2027-07-10T17:00:00+02:00",
    timezone: "Europe/Bratislava",
    venue: { name: "Lab", address: "" },
    info: [],
    brandColor: "#e20074",
    languages: ["EN"],
    status: "draft",
  });

  const room = await data.createRoom({ eventId: draftEvent.id, name: "Stage A", capacity: 50 });
  const session = await data.createSession({
    eventId: draftEvent.id,
    title: "Draft Keynote",
    description: "",
    type: "keynote",
    start: "2027-07-10T09:30:00+02:00",
    end: "2027-07-10T10:15:00+02:00",
    roomId: room.id,
    speakerIds: [],
    language: "EN",
    plenary: true,
  });
  draftSessionId = session.id;

  const org = await data.createAttendee({
    eventId: draftEvent.id,
    email: "org@secret.example",
    name: "Draft Organizer",
    country: "Slovakia",
    isExternal: false,
    role: "organizer",
  });
  draftOrganizerToken = org.calendarToken ?? org.token;
  draftOrganizerCookie = await issueCookie({ kind: "attendee", id: org.id });

  const att = await data.createAttendee({
    eventId: draftEvent.id,
    email: "guest@secret.example",
    name: "Draft Guest",
    country: "Slovakia",
    isExternal: true,
    role: "attendee",
  });
  draftAttendeeToken = att.calendarToken ?? att.token;
  draftAttendeeCookie = await issueCookie({ kind: "attendee", id: att.id });
});

after(() => fs.rmSync(dir, { recursive: true, force: true }));

const get = (route: string, cookie?: string) =>
  app.request(`http://api.test${route}`, { headers: cookie ? { cookie } : {} });

test("seeded TECH FORWARD event without status is treated as published", async () => {
  const res = await get("/api/events/tech-forward");
  assert.equal(res.status, 200);
  const list = (await (await get("/api/events")).json()) as { events: EventConfig[] };
  assert.ok(list.events.some((e) => e.slug === "tech-forward"));
  assert.ok(!list.events.some((e) => e.slug === "secret-summit"));
});

test("draft event returns 404 on public and participant endpoints", async () => {
  const routes = [
    "/api/events/secret-summit",
    "/api/events/secret-summit/sessions",
    "/api/events/secret-summit/now",
    "/api/events/secret-summit/announcements",
    "/api/events/secret-summit/photos",
    "/api/events/secret-summit/stream",
    `/api/sessions/${draftSessionId}`,
    `/api/sessions/${draftSessionId}/ics`,
    `/api/calendar/${draftAttendeeToken}.ics`,
  ];

  for (const route of routes) {
    assert.equal((await get(route)).status, 404, `anon ${route}`);
    assert.equal((await get(route, draftAttendeeCookie)).status, 404, `attendee ${route}`);
    assert.equal((await get(route, otherOrganizerCookie)).status, 404, `other organizer ${route}`);
  }

  // Login to a draft event returns 404 for unknown emails and regular attendees.
  for (const email of ["newcomer@example.com", "guest@secret.example"]) {
    const res = await app.request("http://api.test/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, eventSlug: "secret-summit" }),
    });
    assert.equal(res.status, 404, `login ${email}`);
  }
});

test("platform admin and the draft event's organizer can access it", async () => {
  for (const [label, cookie] of [
    ["admin", adminCookie],
    ["draft organizer", draftOrganizerCookie],
  ] as const) {
    assert.equal((await get("/api/events/secret-summit", cookie)).status, 200, `${label} event`);
    assert.equal((await get("/api/events/secret-summit/sessions", cookie)).status, 200, `${label} sessions`);
    assert.equal((await get("/api/events/secret-summit/now", cookie)).status, 200, `${label} now`);
    assert.equal((await get("/api/events/secret-summit/announcements", cookie)).status, 200, `${label} announcements`);
    assert.equal((await get("/api/events/secret-summit/photos", cookie)).status, 200, `${label} photos`);
    assert.equal((await get(`/api/sessions/${draftSessionId}`, cookie)).status, 200, `${label} session`);
    assert.equal((await get(`/api/sessions/${draftSessionId}/ics`, cookie)).status, 200, `${label} ics`);
    const list = (await (await get("/api/events", cookie)).json()) as { events: EventConfig[] };
    assert.ok(list.events.some((e) => e.slug === "secret-summit"), `${label} events list`);
  }

  // Draft organizer's calendar link works without cookies.
  assert.equal((await get(`/api/calendar/${draftOrganizerToken}.ics`)).status, 200);

  // Draft organizer can initiate login (passes 404 visibility gate; fails only on unconfigured SMTP = 503).
  const loginRes = await app.request("http://api.test/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "org@secret.example", eventSlug: "secret-summit" }),
  });
  assert.notEqual(loginRes.status, 404);
});

test("PATCH /api/admin/events/:slug/status validates auth/input and toggles visibility", async () => {
  const patch = (slug: string, body: unknown, cookie?: string) =>
    app.request(`http://api.test/api/admin/events/${slug}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });

  // 401 for anonymous and non-admin organizer
  assert.equal((await patch("secret-summit", { status: "published" })).status, 401);
  assert.equal((await patch("secret-summit", { status: "published" }, draftOrganizerCookie)).status, 401);
  // 404 unknown slug, 422 invalid status
  assert.equal((await patch("no-such-event", { status: "published" }, adminCookie)).status, 404);
  assert.equal((await patch("secret-summit", { status: "live" }, adminCookie)).status, 422);

  // PUT without status preserves draft
  const putRes = await app.request("http://api.test/api/admin/events/secret-summit", {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({
      name: "Secret Summit v2",
      tagline: "Still draft",
      description: "Draft event",
      start: "2027-07-10T09:00:00+02:00",
      end: "2027-07-10T17:00:00+02:00",
      timezone: "Europe/Bratislava",
      venue: { name: "Lab", address: "" },
      brandColor: "#e20074",
      languages: ["EN"],
    }),
  });
  assert.equal(putRes.status, 200);
  assert.equal(((await putRes.json()) as { event: EventConfig }).event.status, "draft");
  assert.equal((await get("/api/events/secret-summit")).status, 404);

  // Publish -> public endpoints return 200
  const pubRes = await patch("secret-summit", { status: "published" }, adminCookie);
  assert.equal(pubRes.status, 200);
  assert.equal(((await pubRes.json()) as { event: EventConfig }).event.status, "published");
  assert.equal((await get("/api/events/secret-summit")).status, 200);
  assert.equal((await get(`/api/sessions/${draftSessionId}/ics`)).status, 200);
  assert.equal((await get(`/api/calendar/${draftAttendeeToken}.ics`)).status, 200);
  const publicList = (await (await get("/api/events")).json()) as { events: EventConfig[] };
  assert.ok(publicList.events.some((e) => e.slug === "secret-summit"));

  // Move back to draft -> hidden again (404)
  const unpubRes = await patch("secret-summit", { status: "draft" }, adminCookie);
  assert.equal(unpubRes.status, 200);
  assert.equal((await get("/api/events/secret-summit")).status, 404);
});
