import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EventConfig } from "@hacktel/shared";
import { adminCookie, authenticatedCookie } from "./helpers/auth";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-duplicate-event-test-"));
process.env.DATA_DIR = dir;
process.env.GEOCODER_URL = "off";

let app: typeof import("../src/app").app;
let data: typeof import("../src/data").data;

const DAY = 24 * 60 * 60 * 1000;

describe("POST /api/admin/events/:slug/duplicate (O-10)", () => {
  before(async () => {
    ({ app } = await import("../src/app"));
    ({ data } = await import("../src/data"));
  });

  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const post = (slug: string, body: unknown, cookie?: string) =>
    app.request(`/api/admin/events/${slug}/duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });

  it("copies the structure as a draft with new ids and shifted dates, without attendee data", async () => {
    const source = (await data.getEvent("tech-forward"))!;
    const [srcRooms, srcTracks, srcSpeakers, srcSessions] = await Promise.all([
      data.listRooms(source.id),
      data.listTracks(source.id),
      data.listSpeakers(source.id),
      data.listSessions(source.id),
    ]);
    const srcAttendees = (await data.listAttendees(source.id)).length;
    const srcAnnouncements = (await data.listAllAnnouncements(source.id)).length;

    // One year and a week later, same wall-clock time (+02:00 in May → +02:00 in May).
    const res = await post(
      "tech-forward",
      { slug: "tech-forward-2028", name: "TECH FORWARD 2028", start: "2028-05-18T09:00:00+02:00" },
      await adminCookie(),
    );
    assert.equal(res.status, 201);
    const { event } = (await res.json()) as { event: EventConfig };
    assert.equal(event.slug, "tech-forward-2028");
    assert.equal(event.name, "TECH FORWARD 2028");
    assert.equal(event.status, "draft");
    assert.equal(event.sourceEventId, source.id);
    assert.equal(event.start, "2028-05-18T09:00:00+02:00");
    assert.equal(Date.parse(event.end) - Date.parse(event.start), Date.parse(source.end) - Date.parse(source.start));
    assert.deepEqual(event.info, source.info);
    assert.equal(event.brandColor, source.brandColor);
    assert.deepEqual(event.venue, source.venue);

    const [rooms, tracks, speakers, sessions] = await Promise.all([
      data.listRooms(event.id),
      data.listTracks(event.id),
      data.listSpeakers(event.id),
      data.listSessions(event.id),
    ]);
    assert.equal(rooms.length, srcRooms.length);
    assert.equal(tracks.length, srcTracks.length);
    assert.equal(speakers.length, srcSpeakers.length);
    assert.equal(sessions.length, srcSessions.length);

    // New ids, and every reference points into the copy.
    const roomIds = new Set(rooms.map((r) => r.id));
    const trackIds = new Set(tracks.map((t) => t.id));
    const speakerIds = new Set(speakers.map((s) => s.id));
    for (const r of rooms) assert.ok(!srcRooms.some((x) => x.id === r.id));
    for (const s of sessions) {
      assert.ok(!srcSessions.some((x) => x.id === s.id));
      assert.ok(roomIds.has(s.roomId), `${s.title}: room remapped`);
      if (s.trackId) assert.ok(trackIds.has(s.trackId), `${s.title}: track remapped`);
      for (const sid of s.speakerIds) assert.ok(speakerIds.has(sid), `${s.title}: speaker remapped`);
      assert.deepEqual({ going: s.stats.going, waitlist: s.stats.waitlist, checkedIn: s.stats.checkedIn }, { going: 0, waitlist: 0, checkedIn: 0 });
      assert.equal(s.slidesUrl, undefined);
      assert.equal(s.recordingUrl, undefined);
    }

    // Same program, moved by the event offset; room names and speakers carried over.
    const offset = Date.parse(event.start) - Date.parse(source.start);
    const byStart = (a: { start: string; title: string }, b: { start: string; title: string }) =>
      Date.parse(a.start) - Date.parse(b.start) || a.title.localeCompare(b.title);
    const copies = [...sessions].sort(byStart);
    [...srcSessions].sort(byStart).forEach((src, i) => {
      const copy = copies[i];
      assert.equal(copy?.title, src.title);
      assert.equal(Date.parse(copy.start) - Date.parse(src.start), offset);
      assert.equal(Date.parse(copy.end) - Date.parse(src.end), offset);
      assert.equal(rooms.find((r) => r.id === copy.roomId)?.name, srcRooms.find((r) => r.id === src.roomId)?.name);
      assert.deepEqual(
        copy.speakerIds.map((id) => speakers.find((s) => s.id === id)?.name),
        src.speakerIds.map((id) => srcSpeakers.find((s) => s.id === id)?.name),
      );
    });
    assert.ok(offset > 365 * DAY);

    // Nothing from the past edition, and the source is untouched.
    assert.equal((await data.listAttendees(event.id)).length, 0);
    assert.equal((await data.listAllAnnouncements(event.id)).length, 0);
    assert.equal((await data.listPhotos(event.id)).length, 0);
    assert.equal((await data.listAttendees(source.id)).length, srcAttendees);
    assert.equal((await data.listAllAnnouncements(source.id)).length, srcAnnouncements);
    assert.equal((await data.listSessions(source.id)).length, srcSessions.length);
    assert.equal((await data.getEvent("tech-forward"))!.start, source.start);
  });

  it("keeps the dates when no start is given", async () => {
    const source = (await data.getEvent("tech-forward"))!;
    const res = await post("tech-forward", { slug: "tech-forward-copy", name: "Copy" }, await adminCookie());
    assert.equal(res.status, 201);
    const { event } = (await res.json()) as { event: EventConfig };
    assert.equal(Date.parse(event.start), Date.parse(source.start));
    assert.equal(Date.parse(event.end), Date.parse(source.end));
  });

  it("rejects a taken slug, an unknown source, bad input and non-admins", async () => {
    const admin = await adminCookie();
    const taken = await post("tech-forward", { slug: "tech-forward", name: "Again" }, admin);
    assert.equal(taken.status, 409);
    assert.deepEqual(((await taken.json()) as { details: unknown }).details, { field: "slug" });

    assert.equal((await post("no-such-event", { slug: "whatever-new", name: "X" }, admin)).status, 404);
    assert.equal((await post("tech-forward", { slug: "Bad Slug", name: "X" }, admin)).status, 422);
    assert.equal((await post("tech-forward", { slug: "ok-slug", name: "X", start: "tomorrow" }, admin)).status, 422);

    assert.equal((await post("tech-forward", { slug: "anon-copy", name: "X" })).status, 401);
    const organizer = await authenticatedCookie("petra@techforward.example");
    assert.equal((await post("tech-forward", { slug: "org-copy", name: "X" }, organizer)).status, 401);
    assert.equal(await data.getEvent("anon-copy"), null);
    assert.equal(await data.getEvent("org-copy"), null);
  });
});
