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
  const wrongRole = await app.request("http://api.test/api/admin/me", { headers: { cookie: session.replace(/^ba_session=/, "ba_admin=") } });
  assert.equal((await wrongRole.json()).admin, null);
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

test("the per-browser demo clock (ba_now cookie) neither expires sessions nor e-mailed links", async () => {
  // The demo clock widget jumps months ahead (to the event day). Sign-in must keep working.
  const later = "ba_now=2027-10-01T10:00:00%2B02:00";
  await post("/auth/login", { email: "petra@techforward.example" }, later);
  const res = await post("/auth/verify", { token: token() }, later);
  assert.equal(res.status, 200);
  const session = cookie(res);
  assert.equal((await (await me(`${session}; ${later}`)).json()).attendee.email, "petra@techforward.example");
  assert.equal((await (await me(`${session}; ba_now=2028-01-01T00:00:00Z`)).json()).attendee.email, "petra@techforward.example");

  // Same for the platform admin session (ba_admin).
  await post("/admin/login", { email: "admin@techforward.example" }, later);
  const admin = await post("/auth/verify", { token: token() }, later);
  assert.equal(admin.status, 200);
  const adminSession = cookie(admin);
  const adminMe = await app.request("http://api.test/api/admin/me", { headers: { cookie: `${adminSession}; ${later}` } });
  assert.equal((await adminMe.json()).admin.email, "admin@techforward.example");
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
  assert.equal((await (await me(session.replace(/^ba_admin=/, "ba_session="))).json()).attendee, null);
  const adminMe = () => app.request("http://api.test/api/admin/me", { headers: { cookie: session } });
  assert.equal((await (await adminMe()).json()).admin.email, "admin@techforward.example");
  await post("/admin/logout", {}, session);
  assert.equal((await (await adminMe()).json()).admin, null);
});

test("delivery errors and missing SMTP configuration fail closed and invalidate undelivered tokens", async () => {
  const { data } = await import("../src/data");
  const original = data.storeMagicLink.bind(data);
  let captured = "";
  const spy = mock.method(data, "storeMagicLink", async (link: import("../src/data/adapter").StoredMagicLink, now: number) => { captured = link.hash; return original(link, now); });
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
  process.env.AUTH_MAIL_EMAIL_LIMIT = "3";
  for (let n = 0; n < 3; n++) assert.equal((await post("/auth/login", { email: "limit@guest.example", name: "Limit" })).status, 202);
  assert.equal((await post("/auth/login", { email: "limit@guest.example" })).status, 429);
  delete process.env.AUTH_MAIL_EMAIL_LIMIT;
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
  await store.storeMagicLink(link, 0);
  await store.createAuthSession({ ...link, hash: hashToken("session") }, 0);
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

test("four consumed links still allow repeated demos; the configured per-address limit spans auth endpoints", async (t) => {
  const { data } = await import("../src/data");
  const { MockStore } = await import("../src/data/mock-store");
  const store = new MockStore(path.join(dir, "demo-limits"));
  t.mock.method(data, "reserveAuthMail", (email: string, limits: import("../src/data/adapter").AuthMailLimits) => store.reserveAuthMail(email, limits));
  process.env.AUTH_MAIL_EMAIL_LIMIT = "5";
  try {
    for (let n = 0; n < 4; n++) {
      assert.equal((await post("/auth/login", { email: "repeat@guest.example", name: "Repeat" })).status, 202);
      assert.equal((await post("/auth/verify", { token: token() })).status, 200);
    }
    assert.equal((await post("/auth/login", { email: "REPEAT@guest.example" })).status, 202);
    assert.equal((await post("/admin/login", { email: "repeat@guest.example" })).status, 429);
  } finally { delete process.env.AUTH_MAIL_EMAIL_LIMIT; }
});

test("global admission blocks rotating addresses before account creation, regardless of demo clock", async (t) => {
  const { data } = await import("../src/data");
  const { MockStore } = await import("../src/data/mock-store");
  const store = new MockStore(path.join(dir, "global-limits"));
  t.mock.method(data, "reserveAuthMail", (email: string, limits: import("../src/data/adapter").AuthMailLimits) => store.reserveAuthMail(email, limits));
  process.env.AUTH_MAIL_GLOBAL_LIMIT = "2";
  try {
    for (const email of ["first@guest.example", "second@guest.example"]) {
      assert.equal((await post("/auth/login", { email, name: "Guest" })).status, 202);
    }
    assert.equal((await post("/auth/login", { email: "third@guest.example", name: "Guest" }, "ba_now=2030-01-01T00:00:00Z")).status, 429);
    assert.equal(await data.getAttendeeByEmail("ev-techforward-2027", "third@guest.example"), null);
  } finally { delete process.env.AUTH_MAIL_GLOBAL_LIMIT; }
});

test("admission is atomic and renews after an infrastructure timer, not after changing the demo clock", async (t) => {
  const { MockStore } = await import("../src/data/mock-store");
  const store = new MockStore(path.join(dir, "timer-limits"));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const limits = { total: 2, perEmail: 2, windowMs: 900_000 };
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => store.reserveAuthMail("same", limits))), [true, true, false, false]);
  store.reset();
  assert.equal(await store.reserveAuthMail("new-address-after-demo-reset", limits), false);
  t.mock.timers.tick(limits.windowMs);
  assert.equal(await store.reserveAuthMail("same", limits), true);
});

test("invalid/missing production frontend URL fails closed with 503", async () => {
  const originalUrl = process.env.FRONTEND_URL;
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    for (const url of [undefined, "not a URL", "javascript:alert(1)", "https://user:password@example.com"]) {
      if (url === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = url;
      const res = await post("/auth/login", { email: "url@guest.example", name: "URL test" });
      assert.equal(res.status, 503);
      assert.equal(res.headers.get("set-cookie"), null);
    }
  } finally {
    process.env.FRONTEND_URL = originalUrl;
    if (originalEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalEnv;
  }
});

test("cross-site and form confirmations cannot consume a token; same-origin JSON can", async () => {
  await post("/auth/login", { email: "csrf@guest.example", name: "CSRF test" });
  const secret = token();
  const attempts: Record<string, string>[] = [
    { "content-type": "text/plain" },
    { "content-type": "application/json", origin: "https://evil.example" },
    { "content-type": "application/json", "sec-fetch-site": "cross-site" },
  ];
  for (const headers of attempts) {
    const res = await app.request("http://api.test/api/auth/verify", { method: "POST", headers, body: JSON.stringify({ token: secret }) });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("set-cookie"), null);
  }
  const res = await app.request("http://api.test/api/auth/verify", {
    method: "POST", headers: { "content-type": "application/json", origin: "https://events.example" }, body: JSON.stringify({ token: secret }),
  });
  assert.equal(res.status, 200);
});

test("a deleted admin cannot verify an outstanding link", async () => {
  const { data } = await import("../src/data");
  const admin = await data.createAdmin({ email: "removed@guest.example", name: "Removed" });
  assert.equal((await post("/admin/login", { email: admin.email })).status, 202);
  const secret = token();
  await data.deleteAdmin(admin.id);
  const res = await post("/auth/verify", { token: secret });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("set-cookie"), null);
});

test("session cookie omits Secure on plain-HTTP production proxy requests and sets Secure on HTTPS", async () => {
  const originalEnv = process.env.NODE_ENV;
  const originalUrl = process.env.FRONTEND_URL;
  process.env.NODE_ENV = "production";
  process.env.FRONTEND_URL = "http://localhost:3000";
  try {
    assert.equal((await post("/auth/login", { email: "jana@techforward.example" })).status, 202);
    const httpVerify = await app.request("http://api.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-proto": "http", origin: "http://localhost:3000" },
      body: JSON.stringify({ token: token() }),
    });
    assert.equal(httpVerify.status, 200);
    assert.doesNotMatch(httpVerify.headers.get("set-cookie")!, /;\s*Secure/i);

    process.env.FRONTEND_URL = "https://events.example";
    assert.equal((await post("/auth/login", { email: "jana@techforward.example" })).status, 202);
    const httpsVerify = await app.request("http://api.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-proto": "https", origin: "https://events.example" },
      body: JSON.stringify({ token: token() }),
    });
    assert.equal(httpsVerify.status, 200);
    assert.match(httpsVerify.headers.get("set-cookie")!, /;\s*Secure/i);

    // HTTPS public origin behind a TLS terminator whose internal hop to Next.js is plain HTTP (x-forwarded-proto: http).
    assert.equal((await post("/auth/login", { email: "jana@techforward.example" })).status, 202);
    const httpsBehindHttpHop = await app.request("http://api.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-proto": "http", origin: "https://events.example" },
      body: JSON.stringify({ token: token() }),
    });
    assert.equal(httpsBehindHttpHop.status, 200);
    assert.match(httpsBehindHttpHop.headers.get("set-cookie")!, /;\s*Secure/i);
  } finally {
    process.env.FRONTEND_URL = originalUrl;
    if (originalEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalEnv;
  }
});

test("verified e-mail stays signed in across multiple events without leaking organizer role", async () => {
  const { data } = await import("../src/data");
  const second = await data.createEvent({
    slug: "second-conf",
    name: "Second Conf",
    tagline: "Second",
    description: "Second event",
    start: "2027-06-01T09:00:00+02:00",
    end: "2027-06-01T17:00:00+02:00",
    timezone: "Europe/Bratislava",
    venue: { name: "Hall", address: "Main 1" },
    info: [],
    brandColor: "#e20074",
    languages: ["EN"],
    status: "published",
  });
  await data.createAttendee({
    eventId: second.id,
    email: "petra@techforward.example",
    name: "Petra Šimková",
    country: "Slovakia",
    isExternal: false,
    role: "attendee",
  });

  // Sign in on the second event (as attendee) — must still remain signed in as organizer on tech-forward!
  assert.equal((await post("/auth/login", { email: "petra@techforward.example", eventSlug: "second-conf" })).status, 202);
  const verified = await post("/auth/verify", { token: token() });
  assert.equal(verified.status, 200);
  const session = cookie(verified);

  const meSecond = await (await app.request("http://api.test/api/me?eventSlug=second-conf", { headers: { cookie: session } })).json();
  assert.equal(meSecond.attendee.eventId, second.id);
  assert.equal(meSecond.attendee.role, "attendee");

  const meFirst = await (await app.request("http://api.test/api/me?eventSlug=tech-forward", { headers: { cookie: session } })).json();
  assert.equal(meFirst.attendee.eventId, "ev-techforward-2027");
  assert.equal(meFirst.attendee.role, "organizer");

  // Organizer role stays scoped per event: allowed on tech-forward, forbidden on second-conf.
  const firstCheck = await app.request("http://api.test/api/events/tech-forward/photo-check", { headers: { cookie: session } });
  assert.equal(firstCheck.status, 200);
  const secondCheck = await app.request("http://api.test/api/events/second-conf/photo-check", { headers: { cookie: session } });
  assert.equal(secondCheck.status, 403);
});

test("platform admin can manage event photo control, imports, announcements and feedback", async () => {
  assert.equal((await post("/admin/login", { email: "admin@techforward.example" })).status, 202);
  const verified = await post("/auth/verify", { token: token() });
  assert.equal(verified.status, 200);
  const adminSession = cookie(verified);

  assert.equal((await app.request("http://api.test/api/events/tech-forward/photo-check", { headers: { cookie: adminSession } })).status, 200);
  assert.equal((await app.request("http://api.test/api/events/tech-forward/photo-imports", { headers: { cookie: adminSession } })).status, 200);
  assert.equal((await app.request("http://api.test/api/events/tech-forward/photos/review", { headers: { cookie: adminSession } })).status, 200);
  assert.equal((await app.request("http://api.test/api/events/tech-forward/announcements/all", { headers: { cookie: adminSession } })).status, 200);
  assert.equal((await app.request("http://api.test/api/events/tech-forward/feedback", { headers: { cookie: adminSession } })).status, 200);
});
