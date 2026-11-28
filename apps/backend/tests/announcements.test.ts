import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";
import { authenticatedCookie } from "./helpers/auth";

// Fresh seeded store per test run, never the dev data.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-announcements-test-"));

let app: Hono;
before(async () => {
  ({ app } = await import("../src/app"));
});

const BASE = "http://test/api";

async function call(path: string, init: RequestInit = {}) {
  const res = await app.request(`${BASE}${path}`, init);
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const asJson = (method: string, body: unknown, cookie: string): RequestInit => ({
  method,
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify(body),
});

const visible = async () => (await call("/events/tech-forward/announcements")).body.announcements as {
  id: string;
  message: string;
  status: string;
  pinned: boolean;
}[];

const organized = async () => (await call("/events/tech-forward/announcements/all", { headers: { cookie: await petra() } })).body.announcements as {
  id: string;
  status: string;
  pinned: boolean;
  publishAt?: string;
}[];

let petraCookie: string | undefined;
const petra = async () => (petraCookie ??= await authenticatedCookie("petra@techforward.example"));
let janaCookie: string | undefined;
const jana = async () => (janaCookie ??= await authenticatedCookie("jana@techforward.example"));

test("attendee listing only shows live announcements", async () => {
  const list = await visible();
  assert.ok(list.length >= 1, "seeded welcome announcement is visible");
  assert.ok(list.every((a) => a.status === "published"));
  assert.ok(!list.some((a) => a.message.includes("draft test")));
});

test("a draft is invisible to attendees but listed for the organizer", async () => {
  const created = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "draft test — not published yet", level: "info", status: "draft" }, await petra()),
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.announcement.status, "draft");

  assert.ok(!(await visible()).some((a) => a.id === created.body.announcement.id));
  const all = await organized();
  assert.ok(all.some((a) => a.id === created.body.announcement.id && a.status === "draft"));
});

test("a scheduled announcement appears only after its time (demo clock)", async () => {
  // Demo clock in this suite is real time; schedule far in the future and then re-list with a shifted clock.
  const created = await call(
    "/events/tech-forward/announcements",
    asJson(
      "POST",
      { message: "scheduled test — doors open", level: "info", status: "scheduled", publishAt: "2099-05-12T09:00:00+02:00" },
      await petra(),
    ),
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.announcement.status, "scheduled");

  assert.ok(!(await visible()).some((a) => a.id === created.body.announcement.id), "not visible before publishAt");

  const future = await call("/events/tech-forward/announcements", {
    headers: { cookie: "ba_now=2099-05-12T10%3A00%3A00%2B02%3A00" },
  });
  const list = future.body.announcements as { id: string }[];
  assert.ok(list.some((a) => a.id === created.body.announcement.id), "visible once the clock passes publishAt");
});

test("scheduled without publishAt is rejected", async () => {
  const res = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "no time", level: "info", status: "scheduled" }, await petra()),
  );
  assert.equal(res.status, 422);
});

test("pinned announcements sort above newer regular ones", async () => {
  const older = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "pin me please", level: "info", status: "published", pinned: true }, await petra()),
  );
  assert.equal(older.status, 201);
  const newer = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "brand new, not pinned", level: "info", status: "published" }, await petra()),
  );
  assert.equal(newer.status, 201);

  const list = await visible();
  assert.equal(list[0].id, older.body.announcement.id, "pinned announcement is first");
  assert.ok(list.findIndex((a) => a.id === newer.body.announcement.id) > 0);
});

test("organizer can edit and delete; attendees cannot", async () => {
  const created = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "edit me", level: "info", status: "draft" }, await petra()),
  );
  const id = created.body.announcement.id as string;

  const janaRes = await call(`/events/tech-forward/announcements/${id}`, asJson("PUT", { message: "hijack" }, await jana()));
  assert.equal(janaRes.status, 403);
  const janaDel = await call(`/events/tech-forward/announcements/${id}`, { method: "DELETE", headers: { cookie: await jana() } });
  assert.equal(janaDel.status, 403);

  const edited = await call(`/events/tech-forward/announcements/${id}`, asJson("PUT", { message: "edited text", pinned: true }, await petra()));
  assert.equal(edited.status, 200);
  assert.equal(edited.body.announcement.message, "edited text");
  assert.equal(edited.body.announcement.pinned, true);

  // Publishing a scheduled one clears publishAt.
  const published = await call(`/events/tech-forward/announcements/${id}`, asJson("PUT", { status: "published" }, await petra()));
  assert.equal(published.status, 200);
  assert.equal(published.body.announcement.publishAt, undefined);

  assert.equal((await call(`/events/tech-forward/announcements/${id}`, { method: "DELETE", headers: { cookie: await petra() } })).status, 200);
  assert.equal((await call(`/events/tech-forward/announcements/${id}`, { method: "DELETE", headers: { cookie: await petra() } })).status, 404);
  assert.equal((await call(`/events/tech-forward/announcements/${id}`, asJson("PUT", { message: "gone" }, await petra()))).status, 404);
});

test("announcement writes need a signed-in organizer", async () => {
  assert.equal((await call("/events/tech-forward/announcements/all")).status, 401);
  assert.equal((await call("/events/tech-forward/announcements", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 401);
});
