import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { MockStore } from "../src/data/mock-store";
import { signInBaseUrl } from "../src/lib/auth-config";
import { findEventChat, openEventChat } from "../src/ai/event-chat";
import { resetCheckRuns, runChecks } from "../src/ai/photo-check";
import { authenticatedCookie } from "./helpers/auth";

let tempDir = "";
let app: (typeof import("../src/app"))["app"];
let data: (typeof import("../src/data"))["data"];
let validPng: Buffer;

describe("backend validations and edge cases (#118)", () => {
  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-edge-cases-"));
    process.env.DATA_DIR = tempDir;
    process.env.DEMO_NOW = "2027-05-12T10:40:00+02:00";
    process.env.GEOCODER_URL = "off";
    delete process.env.DATABASE_URL;
    ({ app } = await import("../src/app"));
    ({ data } = await import("../src/data"));
    validPng = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 226, g: 0, b: 116 } } })
      .png()
      .toBuffer();
  });

  after(() => {
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("POST /api/events/:slug/photos rejects unknown or cross-event sessionId with 404", async () => {
    const organizer = await authenticatedCookie("petra@techforward.example", "2027-05-12T10:40:00+02:00");
    const otherEvent = await data.createEvent({
      slug: "other-photo-ev",
      name: "Other Event",
      tagline: "",
      description: "",
      start: "2027-06-01T09:00:00+02:00",
      end: "2027-06-01T17:00:00+02:00",
      timezone: "Europe/Bratislava",
      venue: { name: "Other Hall", address: "" },
      info: [],
      brandColor: "#2563eb",
      languages: ["EN"],
      status: "published",
    });
    const otherRoom = await data.createRoom({ eventId: otherEvent.id, name: "Other Room", capacity: 20 });
    const otherSession = await data.createSession({
      eventId: otherEvent.id,
      title: "Other Talk",
      description: "",
      type: "talk",
      start: "2027-06-01T10:00:00+02:00",
      end: "2027-06-01T11:00:00+02:00",
      roomId: otherRoom.id,
      speakerIds: [],
      language: "EN",
      plenary: false,
    });

    const upload = (sessionId: string) => {
      const form = new FormData();
      form.set("file", new File([new Uint8Array(validPng)], "test.png", { type: "image/png" }));
      form.set("sessionId", sessionId);
      return app.request("/api/events/tech-forward/photos", {
        method: "POST",
        headers: { Cookie: organizer },
        body: form,
      });
    };

    assert.equal((await upload("does-not-exist")).status, 404);
    assert.equal((await upload(otherSession.id)).status, 404);
  });

  it("unregister does not promote from waitlist while session is still at or over capacity", async () => {
    const store = new MockStore(path.join(tempDir, "waitlist-overbook"));
    const event = (await store.getEvent("tech-forward"))!;
    const room = await store.createRoom({ eventId: event.id, name: "Tiny Lab", capacity: 1 });
    const session = await store.createSession({
      eventId: event.id,
      title: "Tiny Workshop",
      description: "",
      type: "workshop",
      start: event.start,
      end: new Date(Date.parse(event.start) + 45 * 60_000).toISOString(),
      roomId: room.id,
      speakerIds: [],
      language: "EN",
      plenary: false,
      capacity: 1,
    });

    // Check-in never overbooks (#133), so the session gets over capacity the way it can in
    // practice: a-1 takes the seat, a-3 walks in while the organizer briefly allows 2 seats,
    // the limit goes back to 1 (2/1), and then a-2 joins the waitlist.
    const r1 = await store.register("a-1", session.id);
    assert.equal(r1.ok && r1.registration.status, "going");
    const { id: _id, eventId: _eventId, stats: _stats, ...fields } = session;
    await store.updateSession(session.id, { ...fields, capacity: 2 });
    const walkIn = await store.checkIn("a-3", session.id);
    assert.equal(walkIn.ok && walkIn.registration.status, "checked_in");
    await store.updateSession(session.id, { ...fields, capacity: 1 });
    const r2 = await store.register("a-2", session.id);
    assert.equal(r2.ok && r2.registration.status, "waitlist");

    // a-1 cancels -> still 1/1 occupied by a-3, so a-2 must remain on waitlist.
    await store.unregister("a-1", session.id);
    const afterFirst = (await store.listRegistrations("a-2")).find((r) => r.sessionId === session.id);
    assert.equal(afterFirst?.status, "waitlist");

    // a-3 cancels -> 0/1 occupied, now a-2 is promoted to going.
    await store.unregister("a-3", session.id);
    const afterSecond = (await store.listRegistrations("a-2")).find((r) => r.sessionId === session.id);
    assert.equal(afterSecond?.status, "going");
  });

  it("PUT /api/events/:slug/rooms/:id preserves existing room.description", async () => {
    const organizer = await authenticatedCookie("petra@techforward.example", "2027-05-12T10:40:00+02:00");
    const event = (await data.getEvent("tech-forward"))!;
    const room = await data.createRoom({
      eventId: event.id,
      name: "Room With Directions",
      capacity: 30,
      floor: "Floor 2",
      description: "Behind the coffee bar on the left",
    });

    const res = await app.request(`/api/events/tech-forward/rooms/${room.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: organizer },
      body: JSON.stringify({ name: "Room Renamed", capacity: 35, floor: "Floor 2" }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { room: { name: string; description?: string } };
    assert.equal(body.room.name, "Room Renamed");
    assert.equal(body.room.description, "Behind the coffee bar on the left");
  });

  it("supports comma-separated FRONTEND_URL origins in signInBaseUrl and .ics links", async () => {
    const prev = process.env.FRONTEND_URL;
    try {
      process.env.FRONTEND_URL = "https://primary.example/ , https://secondary.example";
      assert.equal(signInBaseUrl().origin, "https://primary.example");

      const ics = await app.request("/api/sessions/s-5/ics");
      assert.equal(ics.status, 200);
      const body = await ics.text();
      assert.match(body, /https:\/\/primary\.example\/e\/tech-forward\/sessions\/s-5/);
      assert.doesNotMatch(body, /secondary\.example/);

      process.env.FRONTEND_URL = "https://primary.example, not-a-url";
      assert.throws(() => signInBaseUrl());
    } finally {
      if (prev === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = prev;
    }
  });

  it("POST /api/demo/reset clears session cookies and in-memory event-chat sessions", async () => {
    const organizer = await authenticatedCookie("petra@techforward.example", "2027-05-12T10:40:00+02:00");
    const chat = openEventChat(undefined, "admin:adm-1");
    assert.ok(findEventChat(chat.id, "admin:adm-1"));

    const res = await app.request("/api/demo/reset", {
      method: "POST",
      headers: { Cookie: organizer },
    });
    assert.equal(res.status, 200);
    const setCookies = res.headers.getSetCookie().join("\n");
    assert.match(setCookies, /ba_now=;/);
    assert.match(setCookies, /ba_session=;/);
    assert.match(setCookies, /ba_admin=;/);
    assert.equal(findEventChat(chat.id, "admin:adm-1"), null);
  });

  it("runChecks with explicit imported photos waits for an in-flight batch instead of skipping them", async () => {
    resetCheckRuns();
    const event = (await data.getEvent("tech-forward"))!;
    const petra = (await data.getAttendeeByEmail(event.id, "petra@techforward.example"))!;
    const p1 = await data.addPhoto({
      eventId: event.id,
      uploader: petra,
      contentType: "image/png",
      data: validPng,
      status: "pending_check",
    });
    const p2 = await data.addPhoto({
      eventId: event.id,
      uploader: petra,
      contentType: "image/png",
      data: validPng,
      status: "pending_check",
    });

    const origListMarkers = data.listPhotoMarkers.bind(data);
    let releaseFirst!: () => void;
    const firstBlocked = new Promise<void>((r) => (releaseFirst = r));
    let calls = 0;
    data.listPhotoMarkers = async (evId) => {
      calls += 1;
      if (calls === 1) await firstBlocked;
      return origListMarkers(evId);
    };

    try {
      const firstRun = runChecks(event.id, [p1]);
      // Yield so firstRun enters activeRuns and pauses inside loadReferences.
      await new Promise((r) => setTimeout(r, 15));
      let secondSettled = false;
      const secondRun = runChecks(event.id, [p2]).then((res) => {
        secondSettled = true;
        return res;
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(secondSettled, false, "import runChecks must wait for in-flight run");

      releaseFirst();
      const [r1, r2] = await Promise.all([firstRun, secondRun]);
      assert.equal(r1.checked, 1);
      assert.equal(r2.total, 1);
      assert.equal(r2.checked, 1);
    } finally {
      data.listPhotoMarkers = origListMarkers;
      resetCheckRuns();
    }
  });
});
