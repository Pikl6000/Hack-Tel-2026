import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import type { Hono } from "hono";

// A local stand-in for tile.openstreetmap.org: the tests never call the internet.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-tiles-test-"));
process.env.DATA_DIR = dir;
process.env.OSM_USER_AGENT = "tiles-test/1.0";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const calls: { path: string; userAgent?: string; referer?: string }[] = [];
const stub = http.createServer((req, res) => {
  calls.push({ path: req.url!, userAgent: req.headers["user-agent"], referer: req.headers.referer });
  if (req.url!.startsWith("/5/")) return res.writeHead(500).end("down");
  res.writeHead(200, { "content-type": "image/png" }).end(PNG);
});

let app: Hono;
before(async () => {
  await new Promise<void>((r) => stub.listen(0, "127.0.0.1", r));
  process.env.MAP_TILE_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/{z}/{x}/{y}.png`;
  ({ app } = await import("../src/app"));
});
after(() => {
  stub.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (p: string) => app.request(`http://api.test/api/tiles/${p}`, { headers: { referer: "http://localhost:3000/e/x/info" } });

test("tiles are fetched once with our User-Agent, without the visitor's Referer, then served from cache", async () => {
  calls.length = 0;
  for (let i = 0; i < 2; i++) {
    const res = await get("16/36508/22520.png");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.match(res.headers.get("cache-control")!, /max-age=604800/);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
  }
  assert.deepEqual(calls, [{ path: "/16/36508/22520.png", userAgent: "tiles-test/1.0", referer: undefined }]);
});

test("invalid tile coordinates are 404 and never reach the tile server", async () => {
  calls.length = 0;
  for (const p of ["20/0/0.png", "2/4/0.png", "2/0/4.png", "2/0/1.jpg", "x/0/0.png", "2/-1/0.png", "2/0/../1.png"]) {
    assert.equal((await get(p)).status, 404, p);
  }
  assert.equal(calls.length, 0);
});

test("a failing tile server is a 503 and is not cached", async () => {
  calls.length = 0;
  assert.equal((await get("5/1/1.png")).status, 503);
  assert.equal((await get("5/1/1.png")).status, 503);
  assert.equal(calls.length, 2);
});
