import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import nodemailer from "nodemailer";
import type { Hono } from "hono";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-auth-test-"));
process.env.DATA_DIR = dir;
process.env.FRONTEND_URL = "https://events.example";
process.env.SMTP_HOST = "smtp.example";
process.env.SMTP_FROM = "signin@events.example";
process.env.DEMO_NOW = "2027-05-12T10:00:00Z";
const messages: { to: string; text: string }[] = [];
let failDelivery = false;
let app: Hono;
mock.method(nodemailer, "createTransport", () => ({
  async sendMail(message: { to: string; text: string }) {
    if (failDelivery) throw new Error("SMTP unavailable");
    messages.push(message);
  },
  close() {},
}) as any);
before(async () => { ({ app } = await import("../src/app")); });
after(() => { mock.restoreAll(); fs.rmSync(dir, { recursive: true, force: true }); });
const post = (route: string, body: unknown, cookie?: string) => app.request(`http://api.test/api${route}`, {
  method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
});
const token = () => messages.at(-1)!.text.match(/#token=([a-f0-9]{64})/)![1];
const cookie = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];
const me = (session: string) => app.request("http://api.test/api/me", { headers: { cookie: session } });

test("only the e-mailed link creates a session; replay, QR/calendar token and logout cannot authenticate", async () => {
  const res = await post("/auth/login", { email: "jana@techforward.example", next: "/e/tech-forward/agenda" });
  assert.equal(res.status, 202);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.deepEqual(await res.json(), { sent: true, expiresInMinutes: 15 });
  assert.equal(messages.at(-1)!.to, "jana@techforward.example");
  assert.match(messages.at(-1)!.text, /https:\/\/events.example\/auth\/verify#token=/);
  const secret = token();
  assert.ok(!fs.readFileSync(path.join(dir, "db.json"), "utf8").includes(secret));
  const responses = await Promise.all([post("/auth/verify", { token: secret }), post("/auth/verify", { token: secret })]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
  const success = responses.find((r) => r.status === 200)!;
  assert.deepEqual(await success.json(), { next: "/e/tech-forward/agenda" });
  const session = cookie(success);
  assert.match(success.headers.get("set-cookie")!, /HttpOnly/);
  assert.match(success.headers.get("set-cookie")!, /SameSite=Lax/i);
  assert.equal((await (await me(session)).json()).attendee.email, "jana@techforward.example");
  const { data } = await import("../src/data");
  const attendee = await data.getAttendeeByEmail("ev-techforward-2027", "jana@techforward.example");
  assert.equal((await (await me(`ba_session=${attendee!.token}`)).json()).attendee, null);
  assert.equal((await post("/auth/logout", {}, session)).status, 200);
  assert.equal((await (await me(session)).json()).attendee, null);
});

test("links expire at 15 minutes using the demo clock, including the exact boundary", async () => {
  await post("/auth/login", { email: "alex@guest.example" });
  const secret = token();
  process.env.DEMO_NOW = "2027-05-12T10:15:00Z";
  const res = await post("/auth/verify", { token: secret });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("set-cookie"), null);
  process.env.DEMO_NOW = "2027-05-12T10:00:00Z";
});

test("new attendees verify e-mail, safe redirects, and sessions expire", async () => {
  assert.equal((await post("/auth/login", { email: "new@guest.example" })).status, 404);
  assert.equal((await post("/auth/login", { email: "new@guest.example", name: "New guest", next: "//evil.example" })).status, 202);
  const res = await post("/auth/verify", { token: token() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { next: "/e/tech-forward/my" });
  process.env.DEMO_NOW = "2027-05-26T10:00:00Z";
  assert.equal((await (await me(cookie(res))).json()).attendee, null);
  process.env.DEMO_NOW = "2027-05-12T10:00:00Z";
});

test("admin e-mail link issues only the admin session and revoked sessions stop working", async () => {
  assert.equal((await post("/admin/login", { email: "jana@techforward.example" })).status, 403);
  const start = await post("/admin/login", { email: "admin@techforward.example", next: "/admin/events" });
  assert.equal(start.status, 202);
  assert.equal(start.headers.get("set-cookie"), null);
  const res = await post("/auth/verify", { token: token() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { next: "/admin/events" });
  const session = cookie(res);
  assert.match(session, /^ba_admin=/);
  assert.equal((await (await me(session)).json()).attendee, null);
  const adminMe = () => app.request("http://api.test/api/admin/me", { headers: { cookie: session } });
  assert.equal((await (await adminMe()).json()).admin.email, "admin@techforward.example");
  await post("/admin/logout", {}, session);
  assert.equal((await (await adminMe()).json()).admin, null);
});

test("delivery errors and missing SMTP configuration fail closed and invalidate undelivered tokens", async () => {
  const { data } = await import("../src/data");
  const original = data.storeMagicLink.bind(data);
  let captured = "";
  const spy = mock.method(data, "storeMagicLink", async (link: import("../src/data/adapter").StoredMagicLink) => { captured = link.hash; return original(link); });
  failDelivery = true;
  const res = await post("/auth/login", { email: "petra@techforward.example" });
  failDelivery = false;
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.equal(await data.consumeMagicLink(captured, Date.parse(process.env.DEMO_NOW!)), null);
  spy.mock.restore();
  delete process.env.SMTP_HOST;
  assert.equal((await post("/auth/login", { email: "petra@techforward.example" })).status, 503);
  process.env.SMTP_HOST = "smtp.example";
});

test("invalid requests, missing event, throttling and unauthorized access", async () => {
  assert.equal((await post("/auth/login", { email: "bad" })).status, 422);
  assert.equal((await post("/auth/login", { email: "x@example.com", eventSlug: "missing" })).status, 404);
  assert.equal((await post("/auth/verify", { token: "bad" })).status, 422);
  assert.equal((await post("/auth/verify", { token: "a".repeat(64) })).status, 401);
  assert.equal((await app.request("http://api.test/api/auth/verify")).status, 404);
  for (let n = 0; n < 3; n++) assert.equal((await post("/auth/login", { email: "limit@guest.example", name: "Limit" })).status, 202);
  assert.equal((await post("/auth/login", { email: "limit@guest.example" })).status, 429);
  assert.equal((await app.request("http://api.test/api/admin/events")).status, 401);
});

test("redirect validation rejects protocol-relative, backslash, control characters and non-admin paths", async () => {
  const { safeNext } = await import("../src/lib/magic-link");
  for (const raw of ["//evil.test", "/\\evil.test", "/\nevil.test", "https://evil.test"]) assert.equal(safeNext(raw, "/"), "/");
  assert.equal(safeNext("/administrator", "/admin", true), "/admin");
  assert.equal(safeNext("/admin/events", "/admin", true), "/admin/events");
});

test("hashed links and sessions persist after restart; old databases load without auth credentials", async () => {
  const { MockStore } = await import("../src/data/mock-store");
  const { hashToken } = await import("../src/lib/tokens");
  const store = new MockStore(dir);
  const link = { kind: "attendee" as const, id: "a-1", hash: hashToken("restart"), expiresAt: 1000, next: "/" };
  assert.equal(await store.storeMagicLink(link), true);
  await store.createAuthSession({ ...link, hash: hashToken("session") });
  const restarted = new MockStore(dir);
  assert.ok(await restarted.getAuthSession(hashToken("session"), 999));
  assert.ok(await restarted.consumeMagicLink(link.hash, 999));
  assert.equal(await new MockStore(dir).consumeMagicLink(link.hash, 999), null);
  assert.equal(await restarted.getAuthSession(hashToken("session"), 1000), null);
  const { createSeed } = await import("../src/data/seed");
  const oldDir = path.join(dir, "old");
  fs.mkdirSync(oldDir);
  fs.writeFileSync(path.join(oldDir, "db.json"), JSON.stringify(createSeed()));
  const migrated = new MockStore(oldDir);
  assert.equal(await migrated.consumeMagicLink(link.hash, 0), null);
  assert.equal(await migrated.getAuthSession(hashToken("session"), 0), null);

});
