import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";

// Fresh seeded store; no geocoding (the venue map has its own suite).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-event-info-test-"));
process.env.DATA_DIR = dir;
process.env.GEOCODER_URL = "off";

let app: Hono;
let admin: string;
before(async () => {
  ({ app } = await import("../src/app"));
  const { issueSession } = await import("../src/lib/magic-link");
  const fixture = new Hono().post("/", async (c) => {
    await issueSession(c, { kind: "admin", id: "adm-1" });
    return c.json({ ok: true });
  });
  admin = (await fixture.request("http://fixture/", { method: "POST" })).headers.get("set-cookie")!.split(";")[0];
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const base = {
  name: "Info Day",
  start: "2027-06-01T09:00:00+02:00",
  end: "2027-06-01T17:00:00+02:00",
  timezone: "Europe/Bratislava",
  venue: { name: "Hall", address: "" },
  brandColor: "#e20074",
  languages: ["EN"],
};
const send = async (method: "POST" | "PUT", route: string, body: unknown) => {
  const res = await app.request(`http://api.test/api/admin${route}`, {
    method,
    headers: { "content-type": "application/json", cookie: admin },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

test("a new event stores Wi-Fi and practical info sections", async () => {
  const info = [{ title: "Help desk", body: "Next to the entrance." }];
  const { status, body } = await send("POST", "/events", { ...base, slug: "info-day", wifi: { ssid: "Guest", password: "secret" }, info });
  assert.equal(status, 201);
  assert.deepEqual(body.event.wifi, { ssid: "Guest", password: "secret" });
  assert.deepEqual(body.event.info, info);
});

test("an update without Wi-Fi / info keeps them, null clears the Wi-Fi, [] clears the sections", async () => {
  const kept = await send("PUT", "/events/info-day", { ...base, name: "Info Day 2" });
  assert.equal(kept.status, 200);
  assert.equal(kept.body.event.wifi.ssid, "Guest");
  assert.equal(kept.body.event.info.length, 1);

  const cleared = await send("PUT", "/events/info-day", { ...base, wifi: null, info: [] });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.event.wifi, undefined);
  assert.deepEqual(cleared.body.event.info, []);
});

test("half-filled sections and a password without a network are field errors", async () => {
  const res = await send("PUT", "/events/info-day", { ...base, wifi: { ssid: " ", password: "x" }, info: [{ title: "Getting here", body: "" }] });
  assert.equal(res.status, 422);
  const paths = (res.body.details as { path: (string | number)[] }[]).map((d) => d.path.join("."));
  assert.ok(paths.includes("wifi.ssid"), paths.join());
  assert.ok(paths.includes("info.0.body"), paths.join());
});

test("the seeded demo event keeps its Wi-Fi and sections when an old client saves it", async () => {
  const { body: before } = await send("PUT", "/events/tech-forward", {});
  assert.equal(before.error !== undefined, true); // invalid body, nothing saved
  const { data } = await import("../src/data");
  const seeded = (await data.getEvent("tech-forward"))!;
  const { id: _id, slug: _slug, info, wifi, ...fields } = seeded;
  const { status, body } = await send("PUT", "/events/tech-forward", { ...fields, tagline: "Saved by an old client" });
  assert.equal(status, 200);
  assert.deepEqual(body.event.info, info);
  assert.deepEqual(body.event.wifi, wifi);
});
