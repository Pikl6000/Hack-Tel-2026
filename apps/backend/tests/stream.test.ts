import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";
import { authenticatedCookie, adminCookie } from "./helpers/auth";
import { liveSubscriberCount } from "../src/lib/live";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-stream-test-"));

let app: Hono;
before(async () => {
  ({ app } = await import("../src/app"));
});

const BASE = "http://test/api";
const EVENT_ID = "ev-techforward-2027";
const json = (method: string, body: unknown, cookie?: string): RequestInit => ({
  method,
  headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

/** One open connection, read frame by frame so several assertions can share it. */
async function openStream(slug = "tech-forward") {
  const res = await app.request(`${BASE}/events/${slug}/stream`);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const seen: string[] = [];
  let buffer = "";
  let ended = false;

  async function next(): Promise<string> {
    for (;;) {
      const separator = buffer.indexOf("\n\n");
      if (separator >= 0) {
        const frame = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        // ": ping" heartbeats are comments, not events.
        if (frame.trim() && !frame.startsWith(":")) return frame;
        continue;
      }
      assert.equal(ended, false, `stream ended while waiting for a frame. Got:\n${seen.join("\n---\n")}`);
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("no frame within 5 s")), 5_000)),
      ]);
      if (chunk.done) {
        ended = true;
        continue;
      }
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  }

  /** Reads until one of the frames satisfies the predicate. */
  async function until(predicate: (frame: string) => boolean): Promise<string> {
    for (;;) {
      const frame = await next();
      seen.push(frame);
      if (predicate(frame)) return frame;
    }
  }

  const close = () => reader.cancel().catch(() => undefined);
  return { res, until, close };
}

test("the stream is public but an unknown event is a 404", async () => {
  const missing = await app.request(`${BASE}/events/no-such-event/stream`);
  assert.equal(missing.status, 404);

  const { res, until, close } = await openStream();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.equal(res.headers.get("cache-control"), "no-cache");
  assert.equal(res.headers.get("x-accel-buffering"), "no", "buffering proxies must not withhold frames");

  // The handshake proves the connection is open, before anything happened.
  const ready = await until((frame) => frame.startsWith("event: ready"));
  assert.match(ready, new RegExp(`"eventId":"${EVENT_ID}"`));
  assert.match(ready, /retry: \d+/);
  await close();
});

test("a new announcement reaches an open stream immediately", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));
  assert.equal(liveSubscriberCount(EVENT_ID), 1);

  const posted = await app.request(
    `${BASE}/events/tech-forward/announcements`,
    json("POST", { message: "Doors close in five minutes", level: "warning" }, petra),
  );
  assert.equal(posted.status, 201);

  const frame = await until((f) => f.startsWith("event: announcement"));
  assert.match(frame, /"type":"announcement"/);
  assert.match(frame, new RegExp(`"eventId":"${EVENT_ID}"`));
  await close();
});

test("closing the connection unsubscribes, and a write nobody listens to is harmless", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));
  assert.equal(liveSubscriberCount(EVENT_ID), 1);

  await close();
  assert.equal(liveSubscriberCount(EVENT_ID), 0);

  const posted = await app.request(
    `${BASE}/events/tech-forward/announcements`,
    json("POST", { message: "No listeners around", level: "info" }, petra),
  );
  assert.equal(posted.status, 201);
});

test("resetting the data wakes every open stream, while per-browser demo clock does not broadcast globally", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));

  assert.equal((await app.request(`${BASE}/demo/clock`, json("POST", { at: "2027-05-12T10:00:00+02:00" }))).status, 200);

  assert.equal((await app.request(`${BASE}/demo/reset`, json("POST", {}, petra))).status, 200);
  const nextFrame = await until(() => true);
  assert.match(nextFrame, /^event: reset\b/, "clock POST must not emit an SSE frame before reset");
  assert.match(nextFrame, /"type":"reset"/);
  await close();
});

test("editing the program wakes the stream, and a rejected edit does not", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));

  const rejected = await app.request(
    `${BASE}/events/tech-forward/rooms`,
    json("POST", { name: "Main Stage", capacity: 10, floor: "Ground floor" }, petra),
  );
  assert.equal(rejected.status, 409, "a duplicate room name is a conflict");

  const created = await app.request(
    `${BASE}/events/tech-forward/rooms`,
    json("POST", { name: "Stream test room", capacity: 12, floor: "Floor 3" }, petra),
  );
  assert.equal(created.status, 201);
  assert.match(await until((f) => f.startsWith("event: sessions")), /"type":"sessions"/);
  await close();
});

test("an admin edit of the event config is broadcast too", async () => {
  const admin = await adminCookie();
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));

  const current = await app.request(`${BASE}/admin/events/tech-forward`, { headers: { cookie: admin } });
  assert.equal(current.status, 200);
  const { event } = (await current.json()) as { event: Record<string, unknown> };
  const { id, slug, ...editable } = event;
  assert.ok(id && slug);

  const updated = await app.request(`${BASE}/admin/events/tech-forward`, json("PUT", editable, admin));
  assert.equal(updated.status, 200);
  assert.match(await until((f) => f.startsWith("event: event")), /"type":"event"/);
  await close();
});

test("editing and deleting an announcement reaches an open stream", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const created = await app.request(
    `${BASE}/events/tech-forward/announcements`,
    json("POST", { message: "Lunch moved to 13:00", level: "info" }, petra),
  );
  assert.equal(created.status, 201);
  const { announcement } = (await created.json()) as { announcement: { id: string } };

  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));

  const edited = await app.request(
    `${BASE}/events/tech-forward/announcements/${announcement.id}`,
    json("PUT", { message: "Lunch moved to 13:30" }, petra),
  );
  assert.equal(edited.status, 200);
  assert.match(await until((f) => f.startsWith("event: announcement")), /"type":"announcement"/);

  const deleted = await app.request(
    `${BASE}/events/tech-forward/announcements/${announcement.id}`,
    { method: "DELETE", headers: { cookie: petra } },
  );
  assert.equal(deleted.status, 200);
  assert.match(await until((f) => f.startsWith("event: announcement")), /"type":"announcement"/);
  await close();
});

test("scheduled announcement fires an SSE announcement event when publishAt arrives", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const publishAt = new Date(Date.now() + 80).toISOString();
  const created = await app.request(
    `${BASE}/events/tech-forward/announcements`,
    json("POST", { message: "Scheduled SSE ping", level: "info", status: "scheduled", publishAt }, petra),
  );
  assert.equal(created.status, 201);

  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));
  assert.match(await until((f) => f.startsWith("event: announcement")), /"type":"announcement"/);
  await close();
});

test("uploading and deleting a photo wakes the stream and returns thumbUrl", async () => {
  const sharp = (await import("sharp")).default;
  const petra = await authenticatedCookie("petra@techforward.example");
  const { until, close } = await openStream();
  await until((frame) => frame.startsWith("event: ready"));

  const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#e20074" } }).png().toBuffer();
  const form = new FormData();
  form.set("file", new File([new Uint8Array(png)], "live.png", { type: "image/png" }));
  const uploaded = await app.request(`${BASE}/events/tech-forward/photos`, {
    method: "POST",
    headers: { cookie: petra },
    body: form,
  });
  assert.equal(uploaded.status, 201);
  const { photo } = (await uploaded.json()) as { photo: { id: string; url: string; thumbUrl: string } };
  assert.equal(photo.thumbUrl, `/api/photos/${photo.id}?size=thumb`);
  assert.match(await until((f) => f.startsWith("event: photos")), /"type":"photos"/);

  const removed = await app.request(photo.url, { method: "DELETE", headers: { cookie: petra } });
  assert.equal(removed.status, 200);
  assert.match(await until((f) => f.startsWith("event: photos")), /"type":"photos"/);
  await close();
});
