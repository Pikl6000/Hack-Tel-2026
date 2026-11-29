import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";
import { adminCookie, authenticatedCookie } from "./helpers/auth";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-photo-retention-test-"));
process.env.DATA_DIR = dataDir;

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

const call = async (urlPath: string, init: RequestInit = {}) => {
  const res = await app.request(`${BASE}${urlPath}`, init);
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

test("gallery returns availableUntil and hides photos on demo clock without wiping files", async () => {
  const beforeRes = await call("/events/tech-forward/photos");
  assert.equal(beforeRes.status, 200);
  assert.equal(beforeRes.body.expired, false);
  assert.equal(beforeRes.body.availableUntil, "2027-05-26T19:00:00+02:00");
  assert.ok(beforeRes.body.photos.length > 0, "seeded photos visible before expiry");

  const afterClock = "ba_now=" + encodeURIComponent("2027-05-27T10:00:00+02:00");
  const expiredRes = await call("/events/tech-forward/photos", { headers: { cookie: afterClock } });
  assert.equal(expiredRes.status, 200);
  assert.equal(expiredRes.body.expired, true);
  assert.deepEqual(expiredRes.body.photos, []);

  const petraAtFuture = await authenticatedCookie("petra@techforward.example", "2027-05-27T10:00:00+02:00");
  const orgExpiredRes = await call("/events/tech-forward/photos/all", {
    headers: { cookie: `${petraAtFuture}; ${afterClock}` },
  });
  assert.equal(orgExpiredRes.status, 200);
  assert.equal(orgExpiredRes.body.expired, true);
  assert.deepEqual(orgExpiredRes.body.photos, []);

  const fileAtFuture = await app.request(`${BASE}/photos/ph-1`, { headers: { cookie: afterClock } });
  assert.equal(fileAtFuture.status, 404, "photo file hidden when demo clock is past retention");

  // Moving the demo clock back restores visibility because client cookies never delete server files.
  const fileBack = await app.request(`${BASE}/photos/ph-1`);
  assert.equal(fileBack.status, 200);
});

test("organizer and platform admin can update photoRetentionDays", async () => {
  const jana = await authenticatedCookie("jana@techforward.example");
  const petra = await authenticatedCookie("petra@techforward.example");
  const admin = await adminCookie();

  const forbidden = await call("/events/tech-forward/photo-retention", json("PUT", { photoRetentionDays: 7 }, jana));
  assert.equal(forbidden.status, 403);

  const invalid = await call("/events/tech-forward/photo-retention", json("PUT", { photoRetentionDays: -1 }, petra));
  assert.equal(invalid.status, 422);

  const updated = await call("/events/tech-forward/photo-retention", json("PUT", { photoRetentionDays: 0 }, petra));
  assert.equal(updated.status, 200);
  assert.equal(updated.body.photoRetentionDays, 0);

  // With 0 days retention, "Day after" (13 May 2027 10:00) is already past availableUntil (12 May 2027 19:00).
  const dayAfter = "ba_now=" + encodeURIComponent("2027-05-13T10:00:00+02:00");
  const dayAfterGallery = await call("/events/tech-forward/photos", { headers: { cookie: dayAfter } });
  assert.equal(dayAfterGallery.body.availableUntil, "2027-05-12T19:00:00+02:00");
  assert.equal(dayAfterGallery.body.expired, true);
  assert.deepEqual(dayAfterGallery.body.photos, []);

  // Platform admin updates retention through PUT /api/admin/events/:slug.
  const currentEvent = (await call("/admin/events/tech-forward", { headers: { cookie: admin } })).body.event;
  const adminSaved = await call(
    "/admin/events/tech-forward",
    json(
      "PUT",
      {
        name: currentEvent.name,
        tagline: currentEvent.tagline,
        description: currentEvent.description,
        start: currentEvent.start,
        end: currentEvent.end,
        timezone: currentEvent.timezone,
        venue: currentEvent.venue,
        brandColor: currentEvent.brandColor,
        logoUrl: currentEvent.logoUrl,
        languages: currentEvent.languages,
        wifi: currentEvent.wifi ?? null,
        info: currentEvent.info,
        photoRetentionDays: 30,
      },
      admin,
    ),
  );
  assert.equal(adminSaved.status, 200);
  assert.equal(adminSaved.body.event.photoRetentionDays, 30);

  const check30 = await call("/events/tech-forward/photos");
  assert.equal(check30.body.availableUntil, "2027-06-11T19:00:00+02:00");

  // Restore default 14 days for subsequent tests.
  await call("/events/tech-forward/photo-retention", json("PUT", { photoRetentionDays: 14 }, petra));
});

test("slides-summary enforces auth, validates slides, and returns 503 without AI key", async () => {
  assert.equal((await call("/sessions/s-3/slides-summary", { method: "POST" })).status, 401);

  const jana = await authenticatedCookie("jana@techforward.example");
  const petra = await authenticatedCookie("petra@techforward.example");

  // Session without slides → 404.
  assert.equal((await call("/sessions/s-1/slides-summary", json("POST", { locale: "sk" }, jana))).status, 404);

  // Create a session with non-PDF slidesUrl → 422.
  const room = await call("/events/tech-forward/rooms", json("POST", { name: "Summary Room", capacity: 20 }, petra));
  assert.equal(room.status, 201);
  const webSlidesSession = await call(
    "/events/tech-forward/sessions",
    json(
      "POST",
      {
        title: "Web slides talk",
        type: "talk",
        start: "2027-05-12T17:30:00+02:00",
        end: "2027-05-12T18:00:00+02:00",
        roomId: room.body.room.id,
        slidesUrl: "https://example.com/deck",
      },
      petra,
    ),
  );
  assert.equal(webSlidesSession.status, 201);
  assert.equal(
    (await call(`/sessions/${webSlidesSession.body.session.id}/slides-summary`, json("POST", { locale: "en" }, jana))).status,
    422,
  );

  // Session with real PDF slides when AI_API_KEY is unset → 503.
  const prevKey = process.env.AI_API_KEY;
  delete process.env.AI_API_KEY;
  try {
    const pdfSession = await call(
      "/events/tech-forward/sessions",
      json(
        "POST",
        {
          title: "PDF slides talk",
          type: "talk",
          start: "2027-05-12T18:00:00+02:00",
          end: "2027-05-12T18:30:00+02:00",
          roomId: room.body.room.id,
          slidesUrl: "/slides/llm-prototype-to-production.pdf",
        },
        petra,
      ),
    );
    assert.equal(pdfSession.status, 201);
    const res = await call(`/sessions/${pdfSession.body.session.id}/slides-summary`, json("POST", { locale: "sk" }, jana));
    assert.equal(res.status, 503);
  } finally {
    if (prevKey !== undefined) process.env.AI_API_KEY = prevKey;
  }
});

test("real retention expiry marks photos expired and deletes their stored files", async () => {
  const { data } = await import("../src/data");
  const { expireEventPhotos } = await import("../src/lib/photo-retention");

  const seededFile = path.join(dataDir, "files", "photos", "ev-techforward-2027", "ph-1.jpg");
  assert.equal(fs.existsSync(seededFile), true, "seeded photo file exists in dataDir before expiry");

  const event = (await data.getEvent("tech-forward"))!;
  const expiredCount = await expireEventPhotos(event, new Date("2027-06-01T00:00:00+02:00"));
  assert.ok(expiredCount > 0, "at least one photo expired");
  assert.equal(fs.existsSync(seededFile), false, "photo file deleted from disk");

  const stored = await data.listPhotos(event.id);
  const ph1 = stored.find((p) => p.id === "ph-1");
  assert.equal(ph1?.status, "expired");
  assert.ok(ph1?.fileDeletedAt, "fileDeletedAt timestamp recorded");

  const fileRes = await app.request(`${BASE}/photos/ph-1`);
  assert.equal(fileRes.status, 404, "expired photo file is no longer served");
});
