import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { PhotoCheckRun, PhotoCheckSettingsResponse, PhotoImport, PhotoReviewResponse } from "@hacktel/shared";
import sharp from "sharp";
import { authenticatedCookie } from "./helpers/auth";

/**
 * "NO PHOTO" sticker check (#89) with a fake vision model and a fake Google Drive.
 * Photos are re-encoded as WebP, so the fake model tells them apart by shape:
 * a landscape photo "shows" the sticker, a portrait one does not.
 */
let tempDir = "";
let importDir = "";
let server: http.Server;
let app: typeof import("../src/app").app;
let aiConfig: typeof import("../src/ai/config").aiConfig;
let base = "";

/** A real JPEG; "STICKER" in the text = landscape (sticker visible), else portrait. */
const jpeg = (text: string) =>
  sharp({ create: { width: text.includes("STICKER") ? 40 : 20, height: text.includes("STICKER") ? 20 : 40, channels: 3, background: "#e20074" } }).jpeg().toBuffer();
const img = async (text: string) => new Blob([new Uint8Array(await jpeg(text))], { type: "image/jpeg" });

async function fakeVision(body: { messages: { content: unknown }[] }) {
  const parts = body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])) as { type: string; image_url?: { url: string } }[];
  const images = parts.filter((p) => p.type === "image_url").map((p) => Buffer.from(p.image_url!.url.split(",")[1], "base64"));
  const meta = await sharp(images.at(-1)!).metadata();
  const seen = (meta.width ?? 0) > (meta.height ?? 0);
  return { probability: seen ? 0.93 : 0.04, markerIndex: seen ? 1 : 0, reason: seen ? "Sticker on the hoodie." : "No sticker." };
}

const req = async (method: string, url: string, cookie?: string, body?: unknown) =>
  app.request(`http://test/api${url}`, {
    method,
    headers: { ...(cookie && { cookie }), ...(body !== undefined && !(body instanceof FormData) && { "content-type": "application/json" }) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });

const form = (file: Blob, extra: Record<string, string> = {}) => {
  const f = new FormData();
  f.set("file", file, "x.jpg");
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
};

async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean) {
  for (let i = 0; i < 100; i++) {
    const v = await fn();
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("timed out waiting");
}

describe("NO PHOTO sticker check", () => {
  let organizer = "";
  let attendee = "";

  before(async () => {
    server = http.createServer((rq, res) => {
      let raw = "";
      rq.on("data", (c) => (raw += c));
      rq.on("end", async () => {
        res.setHeader("content-type", "application/json");
        const url = new URL(rq.url!, "http://x");
        if (url.pathname.startsWith("/drive/files/") && !url.searchParams.has("alt")) {
          // Folder metadata: only the shared test folder exists.
          if (!url.pathname.endsWith("/FOLDER_123456789")) return void res.writeHead(404).end("{}");
          return void res.end(JSON.stringify({ mimeType: "application/vnd.google-apps.folder" }));
        }
        if (url.pathname === "/drive/files") {
          if (!url.searchParams.get("q")?.includes("'FOLDER_123456789'")) return void res.writeHead(404).end("{}");
          return void res.end(JSON.stringify({ files: [{ id: "d1", name: "d1.jpg", mimeType: "image/jpeg", size: "20" }, { id: "d2", name: "d2.jpg", mimeType: "image/jpeg", size: "20" }] }));
        }
        if (url.pathname.startsWith("/drive/files/")) {
          res.setHeader("content-type", "image/jpeg");
          return void res.end(await jpeg(url.pathname.endsWith("d2") ? "drive STICKER" : "drive clean"));
        }
        const out = await fakeVision(JSON.parse(raw));
        res.end(
          JSON.stringify({
            id: "x",
            object: "chat.completion",
            created: 0,
            model: "fake",
            choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
            usage: { prompt_tokens: 2000, completion_tokens: 40, total_tokens: 2040 },
          }),
        );
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-photo-check-"));
    importDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-photo-import-"));
    fs.mkdirSync(path.join(importDir, "demo"));
    fs.writeFileSync(path.join(importDir, "demo", "ph-1.jpg"), await jpeg("clean crowd"));
    fs.writeFileSync(path.join(importDir, "demo", "ph-2.jpg"), await jpeg("person with STICKER"));
    fs.writeFileSync(path.join(importDir, "demo", "ph-10.png"), await sharp(await jpeg("empty hall")).png().toBuffer());
    fs.writeFileSync(path.join(importDir, "demo", "notes.txt"), "not an image");
    Object.assign(process.env, {
      DATA_DIR: tempDir,
      PHOTO_IMPORT_DIR: importDir,
      AI_BASE_URL: `${base}/v1`,
      AI_API_KEY: "test-key",
      GOOGLE_DRIVE_API_URL: `${base}/drive`,
    });
    delete process.env.DATABASE_URL;
    delete process.env.GOOGLE_API_KEY;
    app = (await import("../src/app")).app;
    aiConfig = (await import("../src/ai/config")).aiConfig;
    organizer = await authenticatedCookie("petra@techforward.example");
    attendee = await authenticatedCookie("jana@techforward.example");
  });

  after(() => {
    server?.close();
    for (const d of [tempDir, importDir]) if (d) fs.rmSync(d, { recursive: true, force: true });
  });

  const galleryIds = async () => ((await (await req("GET", "/events/tech-forward/photos")).json()) as { photos: { id: string }[] }).photos.map((p) => p.id);
  const review = async () => ((await (await req("GET", "/events/tech-forward/photos/review", organizer)).json()) as PhotoReviewResponse).photos;

  it("is for the event's organizers only", async () => {
    assert.equal((await req("GET", "/events/tech-forward/photo-check")).status, 401);
    assert.equal((await req("GET", "/events/tech-forward/photo-check", attendee)).status, 403);
    assert.equal((await req("PUT", "/events/tech-forward/photo-check", attendee, { enabled: true })).status, 403);
    assert.equal((await req("GET", "/events/tech-forward/photos/review", attendee)).status, 403);
    assert.equal((await req("POST", "/events/tech-forward/photo-imports", attendee, { sourceUrl: "local:demo" })).status, 403);
  });

  it("asks for the sticker photo at the first upload or import once the control is on", async () => {
    const on = (await (await req("PUT", "/events/tech-forward/photo-check", organizer, { enabled: true })).json()) as PhotoCheckSettingsResponse;
    assert.deepEqual(on, { enabled: true, markers: [] });
    const res = await req("POST", "/events/tech-forward/photos", organizer, form(await img("clean selfie")));
    assert.equal(res.status, 409);
    const body = (await res.json()) as { error: string; details: { code: string } };
    assert.equal(body.details.code, "sticker_required");
    assert.match(body.error, /sticker/);
    const imp = await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: "local:demo" });
    assert.equal(imp.status, 409);
  });

  it("checks waiting photos once the sticker photo is uploaded", async () => {
    const marker = await req("POST", "/events/tech-forward/photo-markers", organizer, form(await img("MARKER reference"), { label: "NO PHOTO sticker" }));
    assert.equal(marker.status, 201);
    const { marker: m } = (await marker.json()) as { marker: { id: string; url: string; active: boolean } };
    assert.equal(m.active, true);
    assert.equal((await req("GET", m.url.replace("/api", ""), organizer)).status, 200);
    assert.equal((await req("GET", m.url.replace("/api", ""), attendee)).status, 403);

    assert.equal((await req("POST", "/events/tech-forward/photo-checks", organizer)).status, 202);
    const run = await until(
      async () => (await (await req("GET", "/events/tech-forward/photo-checks", organizer)).json()) as PhotoCheckRun,
      (r) => !r.running,
    );
    assert.equal(run.total, 0); // nothing was accepted before the sticker photo
    assert.equal((await review()).length, 0);
  });

  it("flags an uploaded photo with the sticker", async () => {
    const body = (await (await req("POST", "/events/tech-forward/photos", organizer, form(await img("guest with STICKER")))).json()) as {
      photo: { id: string; status: string; markerConfidence: number; markerId: string };
    };
    assert.equal(body.photo.status, "flagged");
    assert.equal(body.photo.markerConfidence, 0.93);
    assert.ok(body.photo.markerId);
    assert.ok(!(await galleryIds()).includes(body.photo.id));
    const queue = await review();
    assert.equal(queue[0].id, body.photo.id);
    assert.equal(queue[0].markerLabel, "NO PHOTO sticker");
  });

  it("imports a local folder, checks it, and skips files it already has", async () => {
    const start = await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: "local:demo" });
    assert.equal(start.status, 202);
    const { import: imp } = (await start.json()) as { import: PhotoImport };
    assert.equal(imp.photosFound, 3);
    const done = await until(
      async () => ((await (await req("GET", `/events/tech-forward/photo-imports/${imp.id}`, organizer)).json()) as { import: PhotoImport }).import,
      (i) => i.status !== "running",
    );
    assert.equal(done.status, "done");
    assert.deepEqual([done.photosImported, done.photosChecked, done.photosFlagged], [3, 3, 1]);
    assert.equal((await review()).filter((p) => p.importId === imp.id).length, 1);

    const again = (await (await req("POST", "/events/tech-forward/photo-imports", organizer, {})).json()) as { import: PhotoImport };
    assert.equal(again.import.sourceUrl, "local:demo"); // remembered as the event's photo folder
    const second = await until(
      async () => ((await (await req("GET", `/events/tech-forward/photo-imports/${again.import.id}`, organizer)).json()) as { import: PhotoImport }).import,
      (i) => i.status !== "running",
    );
    assert.equal(second.photosImported, 0);
  });

  it("imports a shared Google Drive folder and rejects bad links", async () => {
    assert.equal((await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: "https://example.com/x" })).status, 422);
    assert.equal((await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: "local:../etc" })).status, 422);
    const drive = "https://drive.google.com/drive/folders/FOLDER_123456789?usp=sharing";
    assert.equal((await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: drive })).status, 503); // no GOOGLE_API_KEY
    process.env.GOOGLE_API_KEY = "drive-key";
    try {
      assert.equal(
        (await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: "https://drive.google.com/drive/folders/OTHER_FOLDER_99" })).status,
        422,
      );
      const { import: imp } = (await (await req("POST", "/events/tech-forward/photo-imports", organizer, { sourceUrl: drive })).json()) as { import: PhotoImport };
      assert.equal(imp.provider, "google_drive");
      const done = await until(
        async () => ((await (await req("GET", `/events/tech-forward/photo-imports/${imp.id}`, organizer)).json()) as { import: PhotoImport }).import,
        (i) => i.status !== "running",
      );
      assert.deepEqual([done.status, done.photosImported, done.photosFlagged], ["done", 2, 1]);
    } finally {
      delete process.env.GOOGLE_API_KEY;
    }
  });

  it("lets the organizer keep or delete flagged photos", async () => {
    const [keep, drop] = (await review()).filter((p) => p.status === "flagged");
    const kept = await req("POST", `/photos/${keep.id}/review`, organizer, { decision: "keep" });
    assert.equal(((await kept.json()) as { photo: { status: string } }).photo.status, "published");
    assert.ok((await galleryIds()).includes(keep.id));

    assert.equal((await req("POST", `/photos/${drop.id}/review`, attendee, { decision: "delete" })).status, 403);
    const deleted = (await (await req("POST", `/photos/${drop.id}/review`, organizer, { decision: "delete" })).json()) as { photo: { status: string; fileDeletedAt?: string } };
    assert.equal(deleted.photo.status, "discarded");
    assert.ok(deleted.photo.fileDeletedAt);
    assert.equal((await req("GET", `/photos/${drop.id}`, organizer)).status, 404);
    assert.equal((await req("POST", `/photos/${drop.id}/review`, organizer, { decision: "keep" })).status, 409);
  });

  it("never publishes a photo when the AI is unavailable, and rechecks it later", async () => {
    const key = aiConfig.apiKey;
    aiConfig.apiKey = "";
    let id = "";
    try {
      const body = (await (await req("POST", "/events/tech-forward/photos", organizer, form(await img("crowd")))).json()) as { photo: { id: string; status: string } };
      id = body.photo.id;
      assert.equal(body.photo.status, "pending_check");
      // Unchecked photos are hidden from guests and only served to organizers.
      assert.ok(!(await galleryIds()).includes(id));
      assert.equal((await req("GET", `/photos/${id}`, attendee)).status, 404);
      assert.equal((await req("GET", `/photos/${id}`)).status, 404);
      assert.equal((await req("GET", `/photos/${id}`, organizer)).status, 200);
    } finally {
      aiConfig.apiKey = key;
    }
    const re = (await (await req("POST", `/photos/${id}/recheck`, organizer)).json()) as { photo: { status: string } };
    assert.equal(re.photo.status, "published");
  });

  it("lists, deactivates and reactivates sticker photos, and lists imports", async () => {
    const list = (await (await req("GET", "/events/tech-forward/photo-markers", organizer)).json()) as { markers: { id: string; active: boolean; url: string }[] };
    assert.equal(list.markers.length, 1);
    const m = list.markers[0];
    assert.equal((await req("GET", "/events/tech-forward/photo-markers", attendee)).status, 403);
    assert.equal((await req("PATCH", `/photo-markers/${m.id}`, attendee, { active: false })).status, 403);
    assert.equal((await req("PATCH", "/photo-markers/pm-unknown", organizer, { active: false })).status, 404);
    assert.equal((await req("PATCH", `/photo-markers/${m.id}`, organizer, {})).status, 422);
    assert.equal((await req("GET", "/photo-markers/pm-unknown/image", organizer)).status, 404);

    // No sticker photo in use any more: the next upload asks for one again.
    const off = (await (await req("PATCH", `/photo-markers/${m.id}`, organizer, { active: false, label: "Old sticker" })).json()) as { marker: { active: boolean; label: string } };
    assert.deepEqual([off.marker.active, off.marker.label], [false, "Old sticker"]);
    assert.equal((await req("POST", "/events/tech-forward/photos", organizer, form(await img("crowd")))).status, 409);
    assert.equal((await req("PATCH", `/photo-markers/${m.id}`, organizer, { active: true })).status, 200);

    const imports = (await (await req("GET", "/events/tech-forward/photo-imports", organizer)).json()) as { imports: PhotoImport[] };
    assert.ok(imports.imports.length >= 3);
    assert.ok(imports.imports[0].startedAt >= imports.imports.at(-1)!.startedAt);
    assert.equal((await req("GET", "/events/tech-forward/photo-imports", attendee)).status, 403);
    assert.equal((await req("GET", "/events/tech-forward/photo-imports/imp-unknown", organizer)).status, 404);
  });

  it("publishes directly when the control is off", async () => {
    await req("PUT", "/events/tech-forward/photo-check", organizer, { enabled: false });
    const body = (await (await req("POST", "/events/tech-forward/photos", organizer, form(await img("STICKER but no control")))).json()) as { photo: { id: string; status?: string } };
    assert.notEqual(body.photo.status, "pending_check");
    assert.ok((await galleryIds()).includes(body.photo.id));
  });

  it("imports photos into a target session album and rejects unknown or cross-event sessionId (#150)", async () => {
    fs.mkdirSync(path.join(importDir, "album-test"));
    fs.writeFileSync(path.join(importDir, "album-test", "a1.jpg"), await jpeg("keynote shot"));

    // Unknown session -> 404
    const missing = await req("POST", "/events/tech-forward/photo-imports", organizer, {
      sourceUrl: "local:album-test",
      sessionId: "s-does-not-exist",
    });
    assert.equal(missing.status, 404);

    // Cross-event session -> 404
    const { data } = await import("../src/data");
    const otherEvent = await data.createEvent({
      slug: "other-import-event",
      name: "Other Event",
      tagline: "Other",
      description: "Other",
      start: "2027-06-01T09:00:00+02:00",
      end: "2027-06-01T17:00:00+02:00",
      timezone: "Europe/Bratislava",
      venue: { name: "Hall", address: "Main 1" },
      info: [],
      brandColor: "#e20074",
      languages: ["EN"],
      status: "published",
    });
    const otherRoom = await data.createRoom({ eventId: otherEvent.id, name: "Room X", capacity: 30 });
    const otherSession = await data.createSession({
      eventId: otherEvent.id,
      title: "Other Talk",
      description: "Desc",
      type: "talk",
      start: "2027-06-01T10:00:00+02:00",
      end: "2027-06-01T11:00:00+02:00",
      roomId: otherRoom.id,
      speakerIds: [],
      language: "EN",
      plenary: false,
    });
    const cross = await req("POST", "/events/tech-forward/photo-imports", organizer, {
      sourceUrl: "local:album-test",
      sessionId: otherSession.id,
    });
    assert.equal(cross.status, 404);

    // Valid session of the same event -> imported photos get that sessionId
    const start = await req("POST", "/events/tech-forward/photo-imports", organizer, {
      sourceUrl: "local:album-test",
      sessionId: "s-3",
    });
    assert.equal(start.status, 202);
    const { import: imp } = (await start.json()) as { import: PhotoImport };
    const done = await until(
      async () => ((await (await req("GET", `/events/tech-forward/photo-imports/${imp.id}`, organizer)).json()) as { import: PhotoImport }).import,
      (i) => i.status !== "running",
    );
    assert.equal(done.status, "done");
    assert.equal(done.photosImported, 1);

    const gallery = (await (await req("GET", "/events/tech-forward/photos")).json()) as {
      photos: { id: string; importId?: string; sessionId?: string }[];
    };
    const importedPhoto = gallery.photos.find((p) => p.importId === imp.id);
    assert.ok(importedPhoto);
    assert.equal(importedPhoto.sessionId, "s-3");
  });
});
