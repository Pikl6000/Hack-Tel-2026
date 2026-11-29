import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { adminCookie, authenticatedCookie } from "./helpers/auth";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-photos-"));
process.env.DATA_DIR = dir;
delete process.env.DEMO_NOW;

let app: (typeof import("../src/app"))["app"];
before(async () => { ({ app } = await import("../src/app")); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const isWebp = (buf: Buffer) => buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP";

async function upload(cookie: string, file: Blob, name: string) {
  const form = new FormData();
  form.set("file", new File([file], name, { type: file.type }));
  form.set("caption", "Test photo");
  return app.request("/api/events/tech-forward/photos", { method: "POST", headers: { cookie }, body: form });
}

test("seeded gallery photos are real JPEGs with WebP thumbnails", async () => {
  const { photos } = (await (await app.request("/api/events/tech-forward/photos")).json()) as {
    photos: { id: string; url: string; thumbUrl: string }[];
  };
  assert.ok(photos.length >= 10);
  const ph1 = photos.find((p) => p.id === "ph-1");
  assert.ok(ph1);
  assert.equal(ph1.thumbUrl, "/api/photos/ph-1?size=thumb");

  const full = await app.request(ph1.url);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("content-type"), "image/jpeg");

  const thumb = await app.request(ph1.thumbUrl);
  assert.equal(thumb.status, 200);
  assert.equal(thumb.headers.get("content-type"), "image/webp");
  const thumbBuf = Buffer.from(await thumb.arrayBuffer());
  assert.ok(isWebp(thumbBuf));
  const meta = await sharp(thumbBuf).metadata();
  assert.ok(Math.max(meta.width!, meta.height!) <= 640);
  assert.ok(fs.existsSync(path.join(dir, "files/photos/ev-techforward-2027/ph-1.thumb.webp")), "thumbnail is cached on disk");
});

test("an organizer upload is stored as WebP (max 1600 px) in the file volume and can be deleted", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const png = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#e20074" } }).png().toBuffer();
  const res = await upload(petra, new Blob([new Uint8Array(png)], { type: "image/png" }), "big.png");
  assert.equal(res.status, 201);
  const { photo } = (await res.json()) as { photo: { id: string; contentType: string; storageKey: string; url: string; thumbUrl: string } };
  assert.equal(photo.contentType, "image/webp");
  assert.equal(photo.storageKey, `photos/ev-techforward-2027/${photo.id}.webp`);

  const stored = fs.readFileSync(path.join(dir, "files", photo.storageKey));
  assert.ok(isWebp(stored));
  const meta = await sharp(stored).metadata();
  assert.equal(meta.width, 1600);
  assert.equal(meta.height, 1067);

  const thumb = await app.request(photo.thumbUrl);
  assert.equal(thumb.headers.get("content-type"), "image/webp");

  const del = await app.request(photo.url, { method: "DELETE", headers: { cookie: petra } });
  assert.equal(del.status, 200);
  assert.equal(fs.existsSync(path.join(dir, "files", photo.storageKey)), false);
  assert.equal(fs.existsSync(path.join(dir, "files", photo.storageKey.replace(".webp", ".thumb.webp"))), false);
  assert.equal((await app.request(photo.url)).status, 404);
});

test("upload rejects files that are not images, and attendees", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const fake = await upload(petra, new Blob(["not an image"], { type: "image/jpeg" }), "fake.jpg");
  assert.equal(fake.status, 400);

  // A small file can still decode to a huge bitmap: over 50 Mpx is refused before it eats the memory.
  const huge = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: "#000" } }).png().toBuffer();
  assert.ok(huge.length < 10 * 1024 * 1024);
  const tooBig = await upload(petra, new Blob([new Uint8Array(huge)], { type: "image/png" }), "huge.png");
  assert.equal(tooBig.status, 400);

  const jana = await authenticatedCookie("jana@techforward.example");
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).png().toBuffer();
  const denied = await upload(jana, new Blob([new Uint8Array(png)], { type: "image/png" }), "x.png");
  assert.equal(denied.status, 403);

  assert.equal((await app.request("/api/photos/ph-missing")).status, 404);
});

test("parallel thumbnail requests share one job, and a photo deleted meanwhile leaves no orphan thumbnail", async () => {
  const { MockStore } = await import("../src/data/mock-store");
  const storeDir = path.join(dir, "store-thumbs");
  const store = new MockStore(storeDir);
  const petra = await store.getAttendeeByEmail("ev-techforward-2027", "petra@techforward.example");
  assert.ok(petra);
  const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#123456" } }).jpeg().toBuffer();
  const add = () => store.addPhoto({ eventId: "ev-techforward-2027", uploader: petra, contentType: "image/jpeg", data: jpg });

  const a = await add();
  const [t1, t2] = await Promise.all([store.getPhotoFile(a.id, "thumb"), store.getPhotoFile(a.id, "thumb")]);
  assert.equal(t1?.contentType, "image/webp");
  assert.equal(t1?.data, t2?.data, "both requests get the same generated buffer");

  const b = await add();
  const pending = store.getPhotoFile(b.id, "thumb");
  assert.equal(await store.deletePhoto(b.id, "ev-techforward-2027"), true);
  await pending;
  assert.equal(fs.existsSync(path.join(storeDir, "files", b.storageKey!.replace(".jpg", ".thumb.webp"))), false);
});

test("seed files are only read from inside the seed folder", async () => {
  const { readSeedFile } = await import("../src/data/seed-photos");
  assert.ok(readSeedFile("photos/ev-techforward-2027/ph-1.jpg"));
  assert.equal(readSeedFile("../seed/files/photos/ev-techforward-2027/ph-1.jpg"), undefined);
  assert.equal(readSeedFile("/etc/hosts"), undefined);
});

test("magic bytes check rejects GIF and SVG spoofed as JPEG on photos and markers", async () => {
  const { detectImageType } = await import("../src/lib/images");
  const { resetPhotoUploadRateLimit } = await import("../src/routes/events");
  resetPhotoUploadRateLimit();
  const petra = await authenticatedCookie("petra@techforward.example");

  // Real GIF89a header disguised with Content-Type: image/jpeg (sharp would decode GIF if unchecked).
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  assert.equal(detectImageType(gif), null);
  const spoofGif = await upload(petra, new Blob([new Uint8Array(gif)], { type: "image/jpeg" }), "anim.jpg");
  assert.equal(spoofGif.status, 400);

  // SVG disguised as PNG
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
  assert.equal(detectImageType(svg), null);
  const spoofSvg = await upload(petra, new Blob([new Uint8Array(svg)], { type: "image/png" }), "x.png");
  assert.equal(spoofSvg.status, 400);

  // Marker upload also verifies magic bytes, not just Content-Type
  const markerForm = new FormData();
  markerForm.set("file", new File([new Uint8Array(gif)], "sticker.jpg", { type: "image/jpeg" }));
  const badMarker = await app.request("/api/events/tech-forward/photo-markers", {
    method: "POST",
    headers: { cookie: petra },
    body: markerForm,
  });
  assert.equal(badMarker.status, 400);

  // Real JPEG / PNG / WebP magic bytes are detected properly
  const jpg = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#e20074" } }).jpeg().toBuffer();
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#e20074" } }).png().toBuffer();
  const webp = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#e20074" } }).webp().toBuffer();
  assert.equal(detectImageType(jpg), "image/jpeg");
  assert.equal(detectImageType(png), "image/png");
  assert.equal(detectImageType(webp), "image/webp");
});

test("photo upload rate limit stops spam uploads with 429", async () => {
  const { PHOTO_UPLOAD_LIMIT, resetPhotoUploadRateLimit } = await import("../src/routes/events");
  resetPhotoUploadRateLimit();
  const petra = await authenticatedCookie("petra@techforward.example");
  const tinyPng = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#123456" } }).png().toBuffer();
  const createdIds: string[] = [];

  for (let i = 0; i < PHOTO_UPLOAD_LIMIT; i++) {
    const res = await upload(petra, new Blob([new Uint8Array(tinyPng)], { type: "image/png" }), `p-${i}.png`);
    assert.equal(res.status, 201, `upload ${i + 1} should succeed`);
    const body = (await res.json()) as { photo: { id: string } };
    createdIds.push(body.photo.id);
  }

  // Next upload in the same window is blocked with 429
  const limited = await upload(petra, new Blob([new Uint8Array(tinyPng)], { type: "image/png" }), "spam.png");
  assert.equal(limited.status, 429);

  // Clean up uploaded test photos and reset limiter
  for (const id of createdIds) {
    await app.request(`/api/photos/${id}`, { method: "DELETE", headers: { cookie: petra } });
  }
  resetPhotoUploadRateLimit();
});

test("organizer can hide and approve photos; hidden photo disappears from public gallery", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const jana = await authenticatedCookie("jana@techforward.example");

  const moderate = (id: string, body: unknown, cookie?: string) =>
    app.request(`/api/photos/${id}/moderation`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });

  // Auth and validation checks
  assert.equal((await moderate("ph-1", { action: "hide" })).status, 401);
  assert.equal((await moderate("ph-1", { action: "hide" }, jana)).status, 403);
  assert.equal((await moderate("ph-missing", { action: "hide" }, petra)).status, 404);
  assert.equal((await moderate("ph-1", { action: "invalid" }, petra)).status, 422);
  assert.equal((await app.request("/api/events/tech-forward/photos/all", { headers: { cookie: jana } })).status, 403);

  // Hide ph-1 -> disappears from public gallery and GET /api/photos/ph-1 returns 404 for attendees
  const hideRes = await moderate("ph-1", { action: "hide" }, petra);
  assert.equal(hideRes.status, 200);
  const hiddenBody = (await hideRes.json()) as { photo: { status?: string } };
  assert.equal(hiddenBody.photo.status, "flagged");

  const publicAfterHide = (await (await app.request("/api/events/tech-forward/photos")).json()) as { photos: { id: string }[] };
  assert.ok(!publicAfterHide.photos.some((p) => p.id === "ph-1"), "hidden photo must not appear in public gallery");
  assert.equal((await app.request("/api/photos/ph-1")).status, 404, "anonymous cannot fetch hidden photo bytes");
  assert.equal((await app.request("/api/photos/ph-1", { headers: { cookie: jana } })).status, 404, "attendee cannot fetch hidden photo bytes");

  // Organizer still sees it in /photos/all and can fetch its bytes (private, no-store)
  const orgAll = (await (await app.request("/api/events/tech-forward/photos/all", { headers: { cookie: petra } })).json()) as {
    photos: { id: string; status?: string }[];
  };
  assert.equal(orgAll.photos.find((p) => p.id === "ph-1")?.status, "flagged");
  const orgBytes = await app.request("/api/photos/ph-1", { headers: { cookie: petra } });
  assert.equal(orgBytes.status, 200);
  assert.equal(orgBytes.headers.get("cache-control"), "private, no-store");

  // Approve ph-1 -> reappears in public gallery and bytes are public again
  const approveRes = await moderate("ph-1", { action: "approve" }, petra);
  assert.equal(approveRes.status, 200);
  assert.equal(((await approveRes.json()) as { photo: { status?: string } }).photo.status, "published");

  const publicAfterApprove = (await (await app.request("/api/events/tech-forward/photos")).json()) as { photos: { id: string }[] };
  assert.ok(publicAfterApprove.photos.some((p) => p.id === "ph-1"), "approved photo reappears in public gallery");
  assert.equal((await app.request("/api/photos/ph-1")).status, 200);
});

test("a platform admin can add, list, hide and delete photos of any event (#141)", async () => {
  const admin = await adminCookie();
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#e20074" } }).png().toBuffer();
  const form = new FormData();
  form.set("file", new File([new Uint8Array(png)], "admin.png", { type: "image/png" }));
  form.set("sessionId", "s-3");
  const res = await app.request("/api/events/tech-forward/photos", { method: "POST", headers: { cookie: admin }, body: form });
  assert.equal(res.status, 201);
  const { photo } = (await res.json()) as { photo: { id: string; sessionId?: string; uploaderName: string } };
  assert.equal(photo.sessionId, "s-3");
  assert.ok(photo.uploaderName);

  const all = await app.request("/api/events/tech-forward/photos/all", { headers: { cookie: admin } });
  assert.equal(all.status, 200);
  assert.ok(((await all.json()) as { photos: { id: string }[] }).photos.some((p) => p.id === photo.id));

  const hide = await app.request(`/api/photos/${photo.id}/moderation`, {
    method: "PATCH",
    headers: { cookie: admin, "content-type": "application/json" },
    body: JSON.stringify({ action: "hide" }),
  });
  assert.equal(hide.status, 200);
  // A hidden photo stays visible to the admin, but not to the public.
  assert.equal((await app.request(`/api/photos/${photo.id}?size=thumb`, { headers: { cookie: admin } })).status, 200);
  assert.equal((await app.request(`/api/photos/${photo.id}?size=thumb`)).status, 404);
  assert.equal((await app.request(`/api/photos/${photo.id}`, { method: "DELETE", headers: { cookie: admin } })).status, 200);
  assert.equal((await app.request("/api/photos/ph-unknown", { method: "DELETE", headers: { cookie: admin } })).status, 404);

  // Attendees still cannot add photos or list hidden ones; signed-out users get 401.
  const jana = await authenticatedCookie("jana@techforward.example");
  const again = new FormData();
  again.set("file", new File([new Uint8Array(png)], "jana.png", { type: "image/png" }));
  assert.equal((await app.request("/api/events/tech-forward/photos", { method: "POST", headers: { cookie: jana }, body: again })).status, 403);
  assert.equal((await app.request("/api/events/tech-forward/photos/all", { headers: { cookie: jana } })).status, 403);
  assert.equal((await app.request("/api/events/tech-forward/photos/all")).status, 401);
});
