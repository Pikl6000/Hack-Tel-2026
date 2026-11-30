import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import pg from "pg";
import sharp from "sharp";
import { PostgresStore } from "../src/data/postgres-store";
import { HttpError } from "../src/lib/http";

const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? (process.env.DATA_PROVIDER === "postgres" ? process.env.DATABASE_URL : undefined);
const EVENT_ID = "ev-techforward-2027";
const t = (hhmm: string) => `2027-05-12T${hhmm}:00+02:00`;

describe(
  "PostgresStore DataAdapter contract (requires TEST_DATABASE_URL)",
  { skip: !TEST_DB_URL ? "TEST_DATABASE_URL not set" : false },
  () => {
    let pool: pg.Pool;
    let store: PostgresStore;
    let tempDir = "";

    before(async () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-pg-store-"));
      pool = new pg.Pool({ connectionString: TEST_DB_URL!, max: 5 });
      store = new PostgresStore(pool, tempDir);
    });

    beforeEach(async () => {
      await store.reset();
    });

    after(async () => {
      await pool?.end();
      if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it("loads seeded event, rooms, tracks, speakers, sessions, and photos of every status", async () => {
      const event = await store.getEvent("tech-forward");
      assert.ok(event);
      assert.equal(event.id, EVENT_ID);
      assert.equal(event.start, "2027-05-12T08:00:00+02:00");
      assert.equal(event.end, "2027-05-12T19:00:00+02:00");

      const [rooms, tracks, speakers, sessions, photos] = await Promise.all([
        store.listRooms(EVENT_ID),
        store.listTracks(EVENT_ID),
        store.listSpeakers(EVENT_ID),
        store.listSessions(EVENT_ID),
        store.listPhotos(EVENT_ID),
      ]);
      assert.ok(rooms.length >= 6);
      assert.ok(tracks.length >= 3);
      assert.equal(speakers.length, 12);
      assert.equal(sessions.length, 23);
      // Like MockStore, listPhotos returns every status; routes filter (gallery = published, review queue = flagged).
      assert.equal(photos.filter((p) => p.status === "published").length, 10);
      assert.equal(photos.filter((p) => p.status === "flagged").length, 4, "4 flagged seed photos for the review queue");
    });

    it("enforces capacity, waitlist, FIFO promotion, notifications, and room/session capacity growth", async () => {
      const room = await store.createRoom({ eventId: EVENT_ID, name: "PG Test Room", capacity: 5 });
      const session = await store.createSession({
        eventId: EVENT_ID,
        title: "PG Capacity Talk",
        description: "Testing Postgres transactions",
        type: "talk",
        start: t("17:00"),
        end: t("17:45"),
        roomId: room.id,
        capacity: 1,
        speakerIds: ["sp-1"],
        language: "EN",
        plenary: false,
      });
      assert.deepEqual(session.speakerIds, ["sp-1"]);
      assert.equal(session.stats.capacity, 1);

      const u1 = await store.createAttendee({
        eventId: EVENT_ID,
        email: "pg-u1@guest.example",
        name: "U1",
        country: "SK",
        isExternal: true,
        role: "attendee",
      });
      const u2 = await store.createAttendee({
        eventId: EVENT_ID,
        email: "pg-u2@guest.example",
        name: "U2",
        country: "SK",
        isExternal: true,
        role: "attendee",
      });
      const u3 = await store.createAttendee({
        eventId: EVENT_ID,
        email: "pg-u3@guest.example",
        name: "U3",
        country: "SK",
        isExternal: true,
        role: "attendee",
      });

      const r1 = await store.register(u1.id, session.id);
      const r2 = await store.register(u2.id, session.id);
      const r3 = await store.register(u3.id, session.id);
      assert.equal(r1.ok && r1.registration.status, "going");
      assert.equal(r2.ok && r2.registration.status, "waitlist");
      assert.equal(r3.ok && r3.registration.status, "waitlist");

      // Unregister u1 -> promotes u2 (FIFO) and notifies u2.
      await store.unregister(u1.id, session.id);
      const u2Regs = await store.listRegistrations(u2.id);
      assert.equal(u2Regs[0].status, "going");
      const notes = await store.listNotifications(u2.id);
      assert.equal(notes.length, 1);
      assert.equal(notes[0].session.id, session.id);
      assert.equal(await store.dismissNotification(u1.id, notes[0].id), false);
      assert.equal(await store.dismissNotification(u2.id, notes[0].id), true);
      assert.equal(await store.dismissNotification(u2.id, notes[0].id), true, "dismiss is idempotent");
      assert.deepEqual(await store.listNotifications(u2.id), []);

      // Growing session capacity promotes u3 and creates a notification.
      const grown = await store.updateSession(session.id, {
        title: session.title,
        description: session.description,
        type: session.type,
        start: session.start,
        end: session.end,
        roomId: room.id,
        capacity: 2,
        speakerIds: ["sp-2", "sp-1"],
        language: "EN",
        plenary: false,
      });
      assert.deepEqual(grown?.speakerIds, ["sp-2", "sp-1"], "speaker sortOrder is preserved");
      assert.equal((await store.listRegistrations(u3.id))[0].status, "going");
      assert.equal((await store.listNotifications(u3.id)).length, 1);

      // Room double-booking exclusion constraint returns 409.
      await assert.rejects(
        () =>
          store.createSession({
            eventId: EVENT_ID,
            title: "Overlap",
            description: "",
            type: "talk",
            start: t("17:15"),
            end: t("18:00"),
            roomId: room.id,
            speakerIds: [],
            language: "EN",
            plenary: false,
          }),
        (err: unknown) => err instanceof HttpError && err.status === 409,
      );
    });

    it("stores NO PHOTO markers, photo check results and imports (#89)", async () => {
      const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#000000" } }).png().toBuffer();
      const marker = await store.addPhotoMarker({ eventId: EVENT_ID, label: "NO PHOTO sticker", contentType: "image/png", uploadedBy: "a-petra", data: png });
      assert.equal(marker.active, true);
      assert.equal(marker.sizeBytes, png.length);
      assert.ok((await store.listPhotoMarkers(EVENT_ID)).some((m) => m.id === marker.id));
      assert.equal((await store.getPhotoMarkerFile(marker.id))?.data.length, png.length);
      assert.equal((await store.updatePhotoMarker(marker.id, EVENT_ID, { active: false }))?.active, false);
      assert.equal(await store.updatePhotoMarker(marker.id, "ev-other", { active: true }), null);

      const event = await store.updateEvent(EVENT_ID, { photoCheckEnabled: true });
      assert.equal(event?.photoCheckEnabled, true);

      const imp = await store.createPhotoImport({
        eventId: EVENT_ID,
        provider: "local",
        sourceUrl: "local:demo",
        status: "running",
        photosFound: 2,
        photosImported: 0,
        photosFlagged: 0,
        startedBy: "a-petra",
        startedAt: new Date().toISOString(),
      });
      const petra = (await store.getAttendeeByEmail(EVENT_ID, "petra@techforward.example"))!;
      const photo = await store.addPhoto({
        eventId: EVENT_ID,
        uploader: petra,
        contentType: "image/png",
        data: png,
        status: "pending_check",
        source: "local",
        importId: imp.id,
        externalId: "local:demo/1.png",
      });
      assert.equal(photo.status, "pending_check");
      assert.equal(photo.importId, imp.id);

      const flagged = await store.updatePhoto(photo.id, { status: "flagged", markerDetected: true, markerConfidence: 0.91, markerId: marker.id });
      assert.equal(flagged?.status, "flagged");
      assert.equal(flagged?.markerConfidence, 0.91);
      const discarded = await store.updatePhoto(photo.id, { status: "discarded", fileDeletedAt: new Date().toISOString(), markerId: undefined });
      assert.equal(discarded?.markerId, undefined);
      await store.deletePhotoFile(photo.id);
      assert.equal(await store.getPhotoFile(photo.id), null);
      assert.ok((await store.listPhotos(EVENT_ID)).some((p) => p.id === photo.id && p.status === "discarded"), "record stays");

      const done = await store.updatePhotoImport(imp.id, {
        status: "done",
        photosImported: 1,
        photosChecked: 1,
        photosFlagged: 1,
        photosSkippedExisting: 2,
        photosSkippedUnsupported: 3,
        photosSkippedTooLarge: 4,
        finishedAt: new Date().toISOString(),
      });
      assert.equal(done?.status, "done");
      assert.equal(done?.photosChecked, 1);
      assert.deepEqual([done?.photosSkippedExisting, done?.photosSkippedUnsupported, done?.photosSkippedTooLarge], [2, 3, 4]);
      assert.equal((await store.getPhotoImport(imp.id))?.photosFlagged, 1);
      assert.equal((await store.listPhotoImports(EVENT_ID))[0]?.id, imp.id, "newest import first");
    });

    it("persists announcements, Q&A, check-in, feedback upsert, photos, event edits, and atomic auth", async () => {
      // Announcements: draft hidden, scheduled respects clock, pinned first, publish clears publishAt.
      const draft = await store.createAnnouncement({
        eventId: EVENT_ID,
        message: "Draft msg",
        level: "info",
        author: "Petra",
        status: "draft",
        pinned: false,
      });
      const pinned = await store.createAnnouncement({
        eventId: EVENT_ID,
        message: "Pinned msg",
        level: "warning",
        author: "Petra",
        status: "published",
        pinned: true,
      });
      const live = await store.listAnnouncements(EVENT_ID);
      assert.equal(live[0].id, pinned.id);
      assert.ok(!live.some((a) => a.id === draft.id));
      const all = await store.listAllAnnouncements(EVENT_ID);
      assert.ok(all.some((a) => a.id === draft.id));
      const updatedAnn = await store.updateAnnouncement(draft.id, EVENT_ID, { status: "published", publishAt: t("12:00") });
      assert.equal(updatedAnn?.publishAt, undefined);
      assert.equal(await store.deleteAnnouncement(draft.id, EVENT_ID), true);

      // Check-in + feedback upsert + Q&A votes.
      const checkIn = await store.checkIn("a-2", "s-5");
      assert.ok(checkIn.ok);
      const reg = checkIn.registration;
      assert.equal(reg.status, "checked_in");
      assert.ok(reg.checkedInAt);

      // Check-in never overbooks: walk-in and waitlist are refused on a full session.
      const tinyRoom = await store.createRoom({ eventId: EVENT_ID, name: "Tiny check-in room", capacity: 1 });
      const tiny = await store.createSession({
        eventId: EVENT_ID,
        title: "Tiny check-in session",
        description: "",
        type: "talk",
        start: t("18:00"),
        end: t("18:30"),
        roomId: tinyRoom.id,
        speakerIds: [],
        language: "EN",
        plenary: false,
      });
      assert.equal((await store.register("a-2", tiny.id)).ok, true);
      const waitlisted = await store.register("a-3", tiny.id);
      assert.equal(waitlisted.ok && waitlisted.registration.status, "waitlist");
      assert.deepEqual(await store.checkIn("a-3", tiny.id), { ok: false, reason: "waitlist" });
      assert.deepEqual(await store.checkIn("a-1", tiny.id), { ok: false, reason: "full" });
      assert.deepEqual(await store.checkIn("a-2", "s-missing"), { ok: false, reason: "not_found" });
      const tinyStats = (await store.getSession(tiny.id))?.stats;
      assert.deepEqual(tinyStats, { going: 1, waitlist: 1, checkedIn: 0, capacity: 1 });
      await store.deleteSession(tiny.id);
      await store.deleteRoom(tinyRoom.id);

      const fb1 = await store.addFeedback({ sessionId: "s-5", attendeeId: "a-2", rating: 4, comment: "Good" });
      const fb2 = await store.addFeedback({ sessionId: "s-5", attendeeId: "a-2", rating: 5, comment: "Great" });
      assert.notEqual(fb1.id, fb2.id);
      const s5Fb = (await store.listFeedback("s-5")).filter((f) => f.attendeeId === "a-2");
      assert.equal(s5Fb.length, 1);
      assert.equal(s5Fb[0].rating, 5);

      const q = await store.addQuestion({ sessionId: "s-5", text: "Does PG work?", author: "Jana" });
      assert.equal((await store.voteQuestion("s-5", q.id, "a-2"))?.votes, 1);
      assert.equal((await store.voteQuestion("s-5", q.id, "a-2"))?.votes, 1, "vote is idempotent");
      assert.equal((await store.setQuestionAnswered("s-5", q.id, true))?.answered, true);
      const qList = await store.listQuestions("s-5", "a-2");
      assert.equal(qList.find((x) => x.id === q.id)?.voted, true);

      // Photos: upload, full + WebP thumb, delete cleans up disk.
      const petra = (await store.getAttendeeByEmail(EVENT_ID, "petra@techforward.example"))!;
      const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#e20074" } }).png().toBuffer();
      const uploaded = await store.addPhoto({
        eventId: EVENT_ID,
        uploader: petra,
        caption: "PG photo",
        contentType: "image/png",
        data: png,
      });
      const thumb = await store.getPhotoFile(uploaded.id, "thumb");
      assert.equal(thumb?.contentType, "image/webp");
      assert.equal(await store.deletePhoto(uploaded.id, EVENT_ID), true);
      assert.equal(await store.getPhotoFile(uploaded.id), null);

      // Event update can explicitly clear wifi.
      const cleared = await store.updateEvent(EVENT_ID, { wifi: undefined });
      assert.equal(cleared?.wifi, undefined);

      // Atomic magic link consumption and shared mail admission surviving reset.
      const hash = "a".repeat(64);
      await store.storeMagicLink({ kind: "attendee", id: "a-2", hash, next: "/e/tech-forward/my", expiresAt: 2000 }, 1000);
      const [c1, c2] = await Promise.all([store.consumeMagicLink(hash, 1500), store.consumeMagicLink(hash, 1500)]);
      assert.equal([c1, c2].filter(Boolean).length, 1, "concurrent magic-link consume succeeds only once");

      const limits = { total: 2, perEmail: 2, windowMs: 60_000 };
      const results = await Promise.all([1, 2, 3].map(() => store.reserveAuthMail("pg-test-email-hash", limits)));
      assert.equal(results.filter(Boolean).length, 2);

      // Reset clears mutations but keeps auth_mail_admissions window.
      await store.reset();
      assert.equal(await store.reserveAuthMail("pg-test-email-hash", limits), false);
      assert.ok((await store.getEvent("tech-forward"))?.wifi, "seed wifi restored after reset");
    });
  },
);
