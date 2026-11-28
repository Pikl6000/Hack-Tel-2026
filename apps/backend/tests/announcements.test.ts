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

test("sorts by effective publish instant across mixed offsets, not lexicographically", async () => {
  const cookie = await petra();
  // 08:30 CEST = 06:30Z. Lexicographically "06:30Z" < seeded "07:45+02:00", but 08:30 CEST is 45 min newer.
  const postedAt0830 = await call("/events/tech-forward/announcements", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${cookie}; ba_now=${encodeURIComponent("2027-05-12T08:30:00+02:00")}`,
    },
    body: JSON.stringify({ message: "08:30 warning banner", level: "warning", status: "published" }),
  });
  assert.equal(postedAt0830.status, 201);

  // Scheduled earlier at 08:00 CEST for 09:15 CEST — once 09:20 arrives, its effective publish time (09:15) beats 08:30.
  const scheduledFor0915 = await call("/events/tech-forward/announcements", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${cookie}; ba_now=${encodeURIComponent("2027-05-12T08:00:00+02:00")}`,
    },
    body: JSON.stringify({
      message: "09:15 scheduled keynote reminder",
      level: "info",
      status: "scheduled",
      publishAt: "2027-05-12T09:15:00+02:00",
    }),
  });
  assert.equal(scheduledFor0915.status, 201);

  const at0835 = (
    await call("/events/tech-forward/announcements", {
      headers: { cookie: `ba_now=${encodeURIComponent("2027-05-12T08:35:00+02:00")}` },
    })
  ).body.announcements as { id: string; pinned: boolean }[];
  const unpinnedAt0835 = at0835.filter((a) => !a.pinned);
  const idx0830 = unpinnedAt0835.findIndex((a) => a.id === postedAt0830.body.announcement.id);
  const idxSeed = unpinnedAt0835.findIndex((a) => a.id === "an-1");
  assert.ok(idx0830 !== -1 && idxSeed !== -1 && idx0830 < idxSeed, "08:30 CEST (06:30Z) must sort above 07:45+02:00");

  const at0920 = (
    await call("/events/tech-forward/announcements", {
      headers: { cookie: `ba_now=${encodeURIComponent("2027-05-12T09:20:00+02:00")}` },
    })
  ).body.announcements as { id: string; pinned: boolean }[];
  const unpinnedAt0920 = at0920.filter((a) => !a.pinned);
  const idxScheduled = unpinnedAt0920.findIndex((a) => a.id === scheduledFor0915.body.announcement.id);
  const idx0830After = unpinnedAt0920.findIndex((a) => a.id === postedAt0830.body.announcement.id);
  assert.ok(idxScheduled !== -1 && idxScheduled < idx0830After, "scheduled post sorts by publishAt once live");
});

test("validates publishAt on every status and clears publishAt when status is published", async () => {
  const cookie = await petra();

  // Invalid publishAt rejected even on draft and published.
  for (const status of ["scheduled", "draft", "published"] as const) {
    const bad = await call(
      "/events/tech-forward/announcements",
      asJson("POST", { message: "bad date", level: "info", status, publishAt: "not-a-date" }, cookie),
    );
    assert.equal(bad.status, 422, `invalid publishAt should be 422 for status=${status}`);
  }

  // POST with status="published" and future publishAt clears publishAt so it is immediately live.
  const pubWithFuture = await call(
    "/events/tech-forward/announcements",
    asJson(
      "POST",
      { message: "publish immediately", level: "info", status: "published", publishAt: "2099-05-12T09:00:00+02:00" },
      cookie,
    ),
  );
  assert.equal(pubWithFuture.status, 201);
  assert.equal(pubWithFuture.body.announcement.publishAt, undefined);
  assert.ok((await visible()).some((a) => a.id === pubWithFuture.body.announcement.id));

  // PUT with invalid publishAt on an existing draft is also rejected.
  const draft = await call(
    "/events/tech-forward/announcements",
    asJson("POST", { message: "draft to break", level: "info", status: "draft" }, cookie),
  );
  const badPut = await call(
    `/events/tech-forward/announcements/${draft.body.announcement.id}`,
    asJson("PUT", { publishAt: "invalid-iso" }, cookie),
  );
  assert.equal(badPut.status, 422);
});
