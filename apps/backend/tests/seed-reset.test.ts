import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { MockStore } from "../src/data/mock-store";
import { createSeed } from "../src/data/seed";

const tmpRoot = path.join(process.cwd(), `.test-tmp-${process.pid}`);

function removeTree(target: string) {
  if (!fs.existsSync(target)) return;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) removeTree(full);
    else fs.unlinkSync(full);
  }
  fs.rmdirSync(target);
}

describe("seed data and demo reset", () => {
  let app: (typeof import("../src/app"))["app"];

  before(async () => {
    fs.mkdirSync(tmpRoot, { recursive: true });
    process.env.DATA_DIR = path.join(tmpRoot, "app-data");
    ({ app } = await import("../src/app"));
  });

  after(() => {
    removeTree(tmpRoot);
  });

  it("createSeed populates 12 speaker avatars, seeded gallery photos, and empty demo agendas", () => {
    const seed = createSeed();

    assert.equal(seed.speakers.length, 12);
    for (const speaker of seed.speakers) {
      assert.equal(speaker.photoUrl, `/images/speakers/${speaker.id}.svg`);
    }

    assert.ok(seed.photos.length >= 5, "expected at least 5 seeded gallery photos");
    assert.ok(seed.photos.some((p) => Boolean(p.sessionId)), "expected at least one session-linked photo");
    assert.ok(seed.photos.some((p) => !p.sessionId), "expected at least one event-moment photo");

    const demoIds = new Set(["a-1", "a-2", "a-3"]);
    const demoRegs = seed.registrations.filter((r) => demoIds.has(r.attendeeId));
    assert.equal(demoRegs.length, 0);
  });

  it("MockStore.reset purges mutations and restores deleted seeded photos", async () => {
    const storeDir = path.join(tmpRoot, "store-unit");
    const store = new MockStore(storeDir);

    const initialPhotos = await store.listPhotos("ev-techforward-2027");
    assert.ok(initialPhotos.length >= 5);
    const firstSeedPhoto = initialPhotos[initialPhotos.length - 1];

    const initialFile = await store.getPhotoFile(firstSeedPhoto.id);
    assert.ok(initialFile, "seeded photo file should exist initially");
    assert.ok(initialFile.data.length > 0);

    // Mutate state: register demo user, ask question, add feedback, upload photo, delete a seeded photo
    const reg = await store.register("a-2", "s-5");
    assert.equal(reg.ok, true);
    await store.addQuestion({ sessionId: "s-5", text: "Test question?", author: "Jana Horváthová" });
    await store.addFeedback({ sessionId: "s-5", attendeeId: "a-2", rating: 5, comment: "Great!" });

    const petra = await store.getAttendeeByEmail("ev-techforward-2027", "petra@techforward.example");
    assert.ok(petra);
    const uploaded = await store.addPhoto({
      eventId: "ev-techforward-2027",
      uploader: petra,
      contentType: "image/png",
      caption: "Uploaded during demo",
      data: Buffer.from("fake-png-bytes"),
    });
    assert.ok(await store.getPhotoFile(uploaded.id));

    const deleted = await store.deletePhoto(firstSeedPhoto.id, "ev-techforward-2027");
    assert.equal(deleted, true);
    assert.equal(await store.getPhotoFile(firstSeedPhoto.id), null, "deleted seeded photo must return null");

    // Reset must undo all mutations and restore seeded photo bytes
    store.reset();

    assert.equal((await store.listRegistrations("a-2")).length, 0);
    assert.equal((await store.listQuestions("s-5")).length, 0);
    assert.equal((await store.listFeedback("s-5")).length, 0);
    assert.equal(await store.getPhotoFile(uploaded.id), null, "uploaded photo must be purged");
    assert.equal(fs.existsSync(path.join(storeDir, "photos", uploaded.id)), false, "uploaded photo file must be deleted from disk");

    const restoredFile = await store.getPhotoFile(firstSeedPhoto.id);
    assert.ok(restoredFile, "deleted seeded photo must be restored after reset");
    assert.ok(restoredFile.data.length > 0);
  });

  it("POST /api/demo/reset is organizer-only, restores API state and clears the ba_now demo-clock cookie", async () => {
    // Anonymous and attendee callers must be rejected before anything is wiped.
    const anonReset = await app.request("/api/demo/reset", { method: "POST" });
    assert.equal(anonReset.status, 401);

    const attendeeLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "jana@techforward.example" }),
    });
    assert.equal(attendeeLogin.status, 200);
    const attendeeCookie = attendeeLogin.headers.get("set-cookie")?.split(";")[0];
    assert.ok(attendeeCookie);
    const attendeeReset = await app.request("/api/demo/reset", {
      method: "POST",
      headers: { Cookie: attendeeCookie },
    });
    assert.equal(attendeeReset.status, 403);

    const loginRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "petra@techforward.example" }),
    });
    assert.equal(loginRes.status, 200);
    const sessionCookie = loginRes.headers.get("set-cookie")?.split(";")[0];
    assert.ok(sessionCookie);

    const clockRes = await app.request("/api/demo/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ at: "2027-05-12T10:40:00+02:00" }),
    });
    assert.equal(clockRes.status, 200);

    const annRes = await app.request("/api/events/tech-forward/announcements", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ message: "Temporary demo announcement", level: "warning" }),
    });
    assert.equal(annRes.status, 201);

    const photosBefore = await app.request("/api/events/tech-forward/photos");
    assert.equal(photosBefore.status, 200);
    const { photos } = (await photosBefore.json()) as { photos: { id: string; url: string }[] };
    assert.ok(photos.length >= 5);

    const delRes = await app.request(`/api/photos/${photos[0].id}`, {
      method: "DELETE",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(delRes.status, 200);

    const missingAfterDelete = await app.request(photos[0].url);
    assert.equal(missingAfterDelete.status, 404);

    // Trigger reset as the organizer, with ba_now cookie set
    const resetRes = await app.request("/api/demo/reset", {
      method: "POST",
      headers: { Cookie: `${sessionCookie}; ba_now=2027-05-12T10:40:00%2B02%3A00` },
    });
    assert.equal(resetRes.status, 200);
    assert.deepEqual(await resetRes.json(), { ok: true });

    const setCookieHeader = resetRes.headers.get("set-cookie") ?? "";
    assert.match(setCookieHeader, /ba_now=;/, "reset should clear ba_now cookie");

    // Seeded photo is back to 200 and temporary announcement is gone
    const restoredPhoto = await app.request(photos[0].url);
    assert.equal(restoredPhoto.status, 200);

    const annAfter = await app.request("/api/events/tech-forward/announcements");
    const annJson = (await annAfter.json()) as { announcements: { id: string }[] };
    assert.equal(annJson.announcements.length, 1);
    assert.equal(annJson.announcements[0].id, "an-1");
  });
});
