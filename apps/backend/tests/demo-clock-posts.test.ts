import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { authenticatedCookie } from "./helpers/auth";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-demo-clock-posts-"));
process.env.DATA_DIR = dir;
// The real clock lies before the seeded event day; only the per-browser demo clock moves to it.
delete process.env.DEMO_NOW;

let app: (typeof import("../src/app"))["app"];
before(async () => { ({ app } = await import("../src/app")); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const AT = "2027-05-12T10:40:00+02:00";

test("an announcement posted under the demo clock is stamped with it and listed first (banner)", async () => {
  const petra = await authenticatedCookie("petra@techforward.example", AT);
  const cookie = `${petra}; ba_now=${encodeURIComponent(AT)}`;
  const res = await app.request("/api/events/tech-forward/announcements", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ message: "Room Beta has extra power strips.", level: "warning" }),
  });
  assert.equal(res.status, 201);
  const { announcement } = (await res.json()) as { announcement: { id: string; createdAt: string } };
  assert.equal(Date.parse(announcement.createdAt), Date.parse(AT));

  const list = await feed(AT);
  assert.equal(list[0].id, announcement.id, "the new post must be the latest one");
  assert.equal(list[0].level, "warning");
});

test("a post made later on the demo clock stays hidden until the viewer's clock reaches it", async () => {
  const DAY_AFTER = "2027-05-13T10:00:00+02:00";
  const petra = await authenticatedCookie("petra@techforward.example", DAY_AFTER);
  const res = await app.request("/api/events/tech-forward/announcements", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${petra}; ba_now=${encodeURIComponent(DAY_AFTER)}` },
    body: JSON.stringify({ message: "Slides are online.", level: "warning" }),
  });
  assert.equal(res.status, 201);
  const { announcement } = (await res.json()) as { announcement: { id: string } };

  const atLive = await feed(AT);
  assert.ok(!atLive.some((a) => a.id === announcement.id), "not visible at 10:40 on the event day");
  assert.equal((await feed(DAY_AFTER))[0].id, announcement.id, "newest once the clock reaches it");
});

test("without the demo clock the feed shows every post, also the seeded ones dated on the event day", async () => {
  const res = await app.request("/api/events/tech-forward/announcements");
  const { announcements } = (await res.json()) as { announcements: { id: string }[] };
  assert.ok(announcements.some((a) => a.id === "an-1"), "seeded welcome post is listed at real time");
});

async function feed(at: string) {
  const res = await app.request("/api/events/tech-forward/announcements", { headers: { cookie: `ba_now=${encodeURIComponent(at)}` } });
  return ((await res.json()) as { announcements: { id: string; level: string }[] }).announcements;
}
