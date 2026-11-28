import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { authenticatedCookie } from "./helpers/auth";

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
