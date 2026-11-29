import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const origin = "https://events.example";
const page = `${origin}/e/any-event/my`;
const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
// Cache names follow the worker's VERSION, so bumping it (to drop stale caches) does not break these tests.
const VERSION = source.match(/const VERSION = "([^"]+)"/)[1];
const html = '<html><head><link href="/_next/static/app.css" rel="stylesheet"></head><body><h1>Jana’s ticket</h1><button>Book</button><script src="/app.js"></script><script>secret()</script></body></html>';

function runtime() {
  const handlers = {};
  const buckets = new Map();
  const messages = [];
  const key = (input) => new URL(typeof input === "string" ? input : input.url, origin).href;
  const cacheApi = {
    async open(name) {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const values = buckets.get(name);
      return {
        async match(input) { return values.get(key(input))?.clone(); },
        async put(input, response) { values.set(key(input), response.clone()); },
        async delete(input) { return values.delete(key(input)); },
        async keys() { return [...values.keys()].map((url) => new Request(url)); },
        async addAll(urls) { for (const url of urls) values.set(key(url), new Response("fallback")); },
      };
    },
    async delete(name) { return buckets.delete(name); },
    async keys() { return [...buckets.keys()]; },
  };
  let network = async () => new Response(html, { headers: { "Content-Type": "text/html" } });
  const self = {
    location: { origin },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    clients: { claim: async () => {}, matchAll: async () => [{ postMessage: (data) => messages.push(data) }] },
    skipWaiting: async () => {},
  };
  vm.runInNewContext(source, { self, caches: cacheApi, fetch: (...args) => network(...args), URL, Response, Date });
  return {
    messages,
    async evictAssets() { await cacheApi.delete(`bta-offline-assets-${VERSION}`); },
    setNetwork(handler) { network = handler; },
    async save(path = page) {
      const pending = [];
      handlers.message({ data: { type: "SAVE_PAGE", path }, source: { postMessage: (data) => messages.push(data) }, waitUntil: (p) => pending.push(p) });
      await Promise.all(pending);
    },
    async request(url = page, init = {}) {
      const pending = [];
      let response;
      handlers.fetch({
        request: { url, method: "GET", mode: "navigate", headers: new Headers(), ...init },
        waitUntil: (p) => pending.push(p),
        respondWith: (p) => { response = p; },
      });
      const result = await response;
      await Promise.all(pending);
      return result;
    },
    async saved(path = page) { return (await cacheApi.open(`bta-offline-pages-${VERSION}`)).match(path); },
    async install() { const pending = []; handlers.install({ waitUntil: (p) => pending.push(p) }); await Promise.all(pending); },
  };
}

test("offline copies preserve the ticket, remove scripts and show read-only notice", async () => {
  const app = runtime();
  await app.save();
  app.setNetwork(async () => { throw new Error("offline"); });
  const response = await app.request();
  const body = await response.text();
  assert.match(body, /Jana’s ticket/);
  assert.match(body, /saved offline copy/);
  assert.match(body, /button,form.*display:none/);
  assert.doesNotMatch(body, /<script/i);
  assert.equal(response.headers.get("Content-Type"), "text/html; charset=utf-8");
});

test("failed refresh keeps the last copy; redirect responses and private routes are not saved", async () => {
  const app = runtime();
  await app.save();
  app.setNetwork(async () => Response.redirect(`${origin}/e/any-event/login`));
  await app.save();
  assert.match(await (await app.saved()).text(), /Jana’s ticket/);
  await app.save(`${origin}/e/any-event/admin`);
  assert.equal(app.messages.filter((m) => m.type === "PAGE_SAVED").length, 1);
});

test("logout clears personal copies and cannot be queued offline", async () => {
  const app = runtime();
  await app.save();
  app.setNetwork(async () => { throw new Error("offline"); });
  await assert.rejects(app.request(`${origin}/api/auth/logout`, { method: "POST" }), /offline/);
  assert.equal(await app.saved(), undefined);
  assert.ok(app.messages.some((m) => m.type === "PAGES_CLEARED"));
});

test("a page fetch started before account switching cannot restore the previous ticket", async () => {
  const app = runtime();
  let finish;
  app.setNetwork(() => new Promise((resolve) => { finish = resolve; }));
  const staleSave = app.save();
  app.setNetwork(async () => new Response('{"ok":true}'));
  await app.request(`${origin}/api/auth/login`, { method: "POST" });
  finish(new Response(html, { headers: { "Content-Type": "text/html" } }));
  await staleSave;
  assert.equal(await app.saved(), undefined);
});

test("Next RSC requests fall back to document navigation without caching RSC or API responses", async () => {
  const app = runtime();
  app.setNetwork(async () => { throw new Error("offline"); });
  const response = await app.request(`${page}?_rsc=abc`, { mode: "cors", headers: new Headers({ RSC: "1" }) });
  assert.equal(response.headers.get("Content-Type"), "text/html");
  assert.equal(await app.request(`${origin}/api/me`, { mode: "cors" }), undefined);
});

test("unvisited pages get a useful offline fallback instead of another attendee’s page", async () => {
  const app = runtime();
  await app.install();
  app.setNetwork(async () => { throw new Error("offline"); });
  assert.equal(await (await app.request()).text(), "fallback");
});


test("an offline booking failure preserves saved reading copies", async () => {
  const app = runtime();
  await app.save();
  app.setNetwork(async () => { throw new Error("offline"); });
  await assert.rejects(app.request(`${origin}/api/sessions/session-1/register`, { method: "POST" }), /offline/);
  assert.match(await (await app.saved()).text(), /Jana’s ticket/);
});

test("offline app launch reopens a saved agenda", async () => {
  const app = runtime();
  await app.save(`${origin}/e/any-event/agenda`);
  app.setNetwork(async () => { throw new Error("offline"); });
  const response = await app.request(`${origin}/`);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), `${origin}/e/any-event/agenda`);
});

test("votes and feedback keep the saved ticket, agenda and practical info without refetching", async () => {
  const app = runtime();
  const paths = [page, `${origin}/e/any-event/agenda`, `${origin}/e/any-event/info`];
  for (const path of paths) await app.save(path);
  const fetched = [];
  app.setNetwork(async (request) => {
    fetched.push(request.url);
    return new Response('{"ok":true}');
  });
  await app.request(`${origin}/api/sessions/s1/questions/q1/vote`, { method: "POST" });
  await app.request(`${origin}/api/sessions/s1/feedback`, { method: "POST" });
  assert.equal(fetched.length, 2);
  for (const path of paths) assert.match(await (await app.saved(path)).text(), /Jana’s ticket/);
});

test("booking changes refresh every saved page while preserving the last copies on network failure", async () => {
  const app = runtime();
  const paths = [page, `${origin}/e/any-event/agenda`, `${origin}/e/any-event/info`];
  for (const path of paths) await app.save(path);
  app.setNetwork(async (request) => {
    if (request.url?.includes("/api/")) return new Response('{"ok":true}');
    return new Response(html.replace("Jana’s ticket", "Updated booking"), { headers: { "Content-Type": "text/html" } });
  });
  await app.request(`${origin}/api/me/registrations`, { method: "POST" });
  for (const path of paths) assert.match(await (await app.saved(path)).text(), /Updated booking/);
  app.setNetwork(async (request) => {
    if (request.url?.includes("/api/")) return new Response('{"ok":true}');
    throw new Error("network lost after booking");
  });
  await app.request(`${origin}/api/me/registrations`, { method: "DELETE" });
  for (const path of paths) assert.match(await (await app.saved(path)).text(), /Updated booking/);
});

test("logout during a background booking refresh cannot restore the previous ticket", async () => {
  const app = runtime();
  await app.save();
  let finish;
  let refreshStarted;
  const refreshing = new Promise((resolve) => { refreshStarted = resolve; });
  app.setNetwork((request) => {
    if (request.url?.includes("/api/")) return Promise.resolve(new Response('{"ok":true}'));
    refreshStarted();
    return new Promise((resolve) => { finish = resolve; });
  });
  const booking = app.request(`${origin}/api/me/registrations`, { method: "POST" });
  await refreshing;
  await app.request(`${origin}/api/auth/logout`, { method: "POST" });
  finish(new Response(html, { headers: { "Content-Type": "text/html" } }));
  await booking;
  assert.equal(await app.saved(), undefined);
});

test("trailing slashes use the same snapshot key and offline launch target", async () => {
  const app = runtime();
  await app.save(`${page}/`);
  await app.save(`${origin}/e/any-event/agenda/`);
  app.setNetwork(async () => { throw new Error("offline"); });
  assert.match(await (await app.request(`${page}/`)).text(), /Jana’s ticket/);
  assert.equal((await app.request(`${origin}/`)).headers.get("Location"), `${origin}/e/any-event/agenda`);
});

test("a missing offline shell still returns a valid response after asset cache eviction", async () => {
  const app = runtime();
  await app.install();
  await app.evictAssets();
  app.setNetwork(async () => { throw new Error("offline"); });
  const response = await app.request();
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Reconnect/);
});

test("magic-link verify and admin logout clear saved personal copies", async () => {
  const app = runtime();
  await app.save();
  app.setNetwork(async () => new Response('{"ok":true}'));
  await app.request(`${origin}/api/auth/verify`, { method: "POST" });
  assert.equal(await app.saved(), undefined);
  assert.ok(app.messages.some((m) => m.type === "PAGES_CLEARED"));

  app.setNetwork(async () => new Response(html, { headers: { "Content-Type": "text/html" } }));
  await app.save();
  assert.ok(await app.saved());
  app.setNetwork(async () => new Response('{"ok":true}'));
  await app.request(`${origin}/api/admin/logout`, { method: "POST" });
  assert.equal(await app.saved(), undefined);
});

test("AI chat turns do not refetch saved pages, while event-chat apply refreshes them", async () => {
  const app = runtime();
  await app.save();
  const fetched = [];
  app.setNetwork(async (request) => {
    const url = typeof request === "string" ? request : request.url;
    fetched.push(url);
    if (url.includes("/api/")) return new Response('{"ok":true}');
    return new Response(html.replace("Jana’s ticket", "After apply"), { headers: { "Content-Type": "text/html" } });
  });
  await app.request(`${origin}/api/chat`, { method: "POST" });
  await app.request(`${origin}/api/events/any-event/ai/event-chat`, { method: "POST" });
  await app.request(`${origin}/api/admin/ai/event-chat`, { method: "POST" });
  assert.equal(fetched.length, 3);
  assert.match(await (await app.saved()).text(), /Jana’s ticket/);

  await app.request(`${origin}/api/events/any-event/ai/event-chat/s1/apply`, { method: "POST" });
  assert.match(await (await app.saved()).text(), /After apply/);
});

test("offline snapshot hides both English and Slovak filter and timezone controls", async () => {
  const app = runtime();
  await app.save();
  const body = await (await app.saved()).text();
  assert.match(body, /\[data-offline-hide\]/);
  assert.match(body, /Časové pásmo/);
  assert.match(body, /Filtrovať program/);
});
