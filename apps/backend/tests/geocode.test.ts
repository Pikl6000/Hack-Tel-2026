import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";

// Fresh seeded store, and a local stand-in for Nominatim: the tests never call the internet.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-geocode-test-"));
process.env.DATA_DIR = dir;
process.env.OSM_USER_AGENT = "geocode-test/1.0";

const places: Record<string, { lat: string; lon: string }> = {
  "hlavná 1, košice, slovakia": { lat: "48.7203711", lon: "21.2577411" },
  "námestie slobody 1, bratislava, slovakia": { lat: "48.1520", lon: "17.1124" },
};
const calls: { q: string; userAgent?: string }[] = [];
let failing = false;
const stub = http.createServer((req, res) => {
  const q = new URL(req.url!, "http://stub").searchParams.get("q") ?? "";
  calls.push({ q, userAgent: req.headers["user-agent"] });
  if (failing) return res.writeHead(503).end();
  const hit = places[q.toLowerCase()];
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(hit ? [hit] : []));
});

let app: Hono;
let admin: string;
before(async () => {
  await new Promise<void>((r) => stub.listen(0, "127.0.0.1", r));
  process.env.GEOCODER_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/search`;
  ({ app } = await import("../src/app"));
  const { issueSession } = await import("../src/lib/magic-link");
  const fixture = new Hono().post("/", async (c) => {
    await issueSession(c, { kind: "admin", id: "adm-1" });
    return c.json({ ok: true });
  });
  const res = await fixture.request("http://fixture/", { method: "POST" });
  admin = res.headers.get("set-cookie")!.split(";")[0];
});
after(() => {
  stub.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const event = (slug: string, venue: Record<string, unknown>) => ({
  slug,
  name: "Geo Day",
  start: "2027-06-01T09:00:00+02:00",
  end: "2027-06-01T17:00:00+02:00",
  timezone: "Europe/Bratislava",
  venue: { name: "Unknown Hall", ...venue },
  brandColor: "#e20074",
  languages: ["EN"],
});
const send = async (method: "POST" | "PUT", route: string, body: unknown) => {
  const res = await app.request(`http://api.test/api/admin${route}`, {
    method,
    headers: { "content-type": "application/json", cookie: admin },
    body: JSON.stringify(method === "PUT" ? { ...(body as object), slug: undefined } : body),
  });
  return { status: res.status, venue: ((await res.json()) as { event: { venue: Record<string, unknown> } }).event.venue };
};

test("a new event gets its map pin from the address", async () => {
  calls.length = 0;
  const { status, venue } = await send("POST", "/events", event("geo-day", { address: "Hlavná 1, Košice, Slovakia" }));
  assert.equal(status, 201);
  assert.equal(venue.lat, 48.720371);
  assert.equal(venue.lng, 21.257741);
  assert.deepEqual(calls, [{ q: "Hlavná 1, Košice, Slovakia", userAgent: "geocode-test/1.0" }]);
});

test("a venue with only a name is not looked up, so it never gets a random pin", async () => {
  calls.length = 0;
  const { status, venue } = await send("POST", "/events", event("geo-noaddress", { address: "" }));
  assert.equal(status, 201);
  assert.equal(venue.lat, undefined);
  assert.equal(calls.length, 0);
});

test("coordinates typed in by the admin win and are not looked up", async () => {
  calls.length = 0;
  const { venue } = await send("POST", "/events", event("geo-manual", { address: "Hlavná 1, Košice, Slovakia", lat: 48.1, lng: 17.1 }));
  assert.deepEqual([venue.lat, venue.lng], [48.1, 17.1]);
  assert.equal(calls.length, 0);
});

test("changing the address moves a pin the form re-sent unchanged, but keeps one the admin moved", async () => {
  const base = event("geo-day", { address: "Námestie slobody 1, Bratislava, Slovakia", lat: 48.720371, lng: 21.257741 });
  const moved = await send("PUT", "/events/geo-day", base);
  assert.deepEqual([moved.venue.lat, moved.venue.lng], [48.152, 17.1124]);

  calls.length = 0;
  const same = await send("PUT", "/events/geo-day", event("geo-day", { address: "Námestie slobody 1, Bratislava, Slovakia", lat: 48.152, lng: 17.1124 }));
  assert.deepEqual([same.venue.lat, same.venue.lng], [48.152, 17.1124]);
  assert.equal(calls.length, 0, "an unchanged address is not looked up again");

  const manual = await send("PUT", "/events/geo-day", event("geo-day", { address: "Hlavná 1, Košice, Slovakia", lat: 48.2, lng: 17.2 }));
  assert.deepEqual([manual.venue.lat, manual.venue.lng], [48.2, 17.2]);
});

test("an unknown address saves the event without a pin and drops the old one", async () => {
  const { status, venue } = await send("PUT", "/events/geo-day", event("geo-day", { address: "Nowhere 404", lat: 48.2, lng: 17.2 }));
  assert.equal(status, 200);
  assert.equal(venue.lat, undefined);
  assert.equal(venue.lng, undefined);
});

test("a failing geocoder does not block saving and is not retried with more queries", async () => {
  failing = true;
  calls.length = 0;
  try {
    const { status, venue } = await send("POST", "/events", event("geo-down", { address: "Somewhere 5, Žilina" }));
    assert.equal(status, 201);
    assert.equal(venue.lat, undefined);
    assert.equal(calls.length, 1);
  } finally {
    failing = false;
  }
});
