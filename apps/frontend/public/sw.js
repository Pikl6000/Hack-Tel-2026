/* Offline copies are deliberately script-free: personal tickets and schedules
 * stay readable without replaying bookings or serving stale Next.js RSC trees. */
const PREFIX = "bta-offline-";
const VERSION = "v2";
const PAGES = `${PREFIX}pages-${VERSION}`;
const ASSETS = `${PREFIX}assets-${VERSION}`;
const PAGE_LIMIT = 20;
let generation = 0;
let mutations = 0;
let refreshPending = false;
let writes = Promise.resolve();

const isPage = (url) => url.origin === self.location.origin && !url.search && /^\/e\/[^/]+\/(agenda|my|info)\/?$/.test(url.pathname);
const pageKey = (input) => {
  const url = new URL(input, self.location.origin);
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.href;
};
// Votes, questions, feedback, photos and non-committing AI chat turns do not change saved pages.
const unrelatedWrite = (path) => /^\/api\/sessions\/[^/]+\/(questions|feedback|slides-summary)(\/|$)/.test(path)
  || /^\/api\/(events\/[^/]+\/photos|photos)(\/|$)/.test(path)
  || /^\/api\/(?:chat|ai\/test|admin\/ai\/event-chat|events\/[^/]+\/ai\/event-chat)\/?$/.test(path);
const isAsset = (url) => url.origin === self.location.origin && /^\/_next\/static\/.*\.(css|woff2?)$/.test(url.pathname);

// Serialize writes and invalidations; a response started before an account
// change must never restore the previous attendee's offline ticket afterwards.
function queueWrite(task) {
  const result = writes.then(task);
  writes = result.catch(() => {});
  return result;
}

async function clearPages() {
  generation += 1;
  await queueWrite(() => caches.delete(PAGES));
}

async function notify(message) {
  const clients = await self.clients.matchAll({ type: "window" });
  clients.forEach((client) => client.postMessage(message));
}

async function savePage(url, response, started) {
  url = pageKey(url);
  if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("text/html")) return false;
  const html = await response.text();
  // Fetch the CSS and preloaded fonts even on the first visit, before the worker
  // controlled the page. No JavaScript is needed to read an offline snapshot.
  const assets = [...html.matchAll(/href="([^"]+)"/g)]
    .map((match) => new URL(match[1], url)).filter(isAsset);
  const cache = await caches.open(ASSETS);
  await Promise.all(assets.map(async (asset) => {
    if (await cache.match(asset.href)) return;
    const fetched = await fetch(asset.href);
    if (!fetched.ok) throw new Error("Offline styles unavailable");
    await cache.put(asset.href, fetched);
  }));
  const saved = new Date().toISOString();
  const base = new URL(url).pathname.replace(/\/[^/]+\/?$/, "");
  const banner = `<aside role="status" style="padding:14px 20px;background:#fff1db;color:#583600;font:14px/1.5 system-ui,sans-serif;border-bottom:1px solid #dbba78">You’re viewing a saved offline copy. Bookings and live updates need a connection. Times use the event timezone.<br><time datetime="${saved}">Saved ${saved.replace("T", " ").slice(0, 19)} UTC</time> · <a href="${new URL(url).pathname}" style="color:inherit;text-decoration:underline;font-weight:700">Try online again</a><nav aria-label="Offline pages" style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px"><a href="${base}/agenda" style="color:inherit;text-decoration:underline">Agenda</a><a href="${base}/my" style="color:inherit;text-decoration:underline">My day</a><a href="${base}/info" style="color:inherit;text-decoration:underline">Practical info</a></nav></aside>`;
  const snapshot = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<link\b[^>]*(?:as="script"|rel="modulepreload")[^>]*>/gi, "")
    .replace(/<body\b[^>]*>/i, (body) => `${body}${banner}`)
    .replace("</head>", "<style>button,form,[data-offline-hide],.tf-seg,[aria-label='Time zone'],[aria-label='Časové pásmo'],[aria-label='Filter agenda'],[aria-label='Filtrovať program']{display:none!important}</style></head>");
  return queueWrite(async () => {
    if (started !== generation || mutations) return false;
    const pages = await caches.open(PAGES);
    await pages.delete(url);
    await pages.put(url, new Response(snapshot, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }));
    const keys = await pages.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - PAGE_LIMIT)).map((key) => pages.delete(key)));
    return true;
  });
}

async function refreshSavedPages(started) {
  const pages = await caches.open(PAGES);
  const keys = await pages.keys();
  await Promise.all(keys.map(async (key) => {
    try {
      const response = await fetch(key.url, { credentials: "same-origin", cache: "no-store", headers: { Accept: "text/html" } });
      await savePage(key.url, response, started);
    } catch { /* Keep the last good ticket/info copy if refreshing fails. */ }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const assets = await caches.open(ASSETS);
    await assets.addAll(["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png"]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== PAGES && key !== ASSETS).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "SAVE_PAGE") return;
  const url = new URL(pageKey(event.data.path));
  if (!isPage(url)) return;
  const started = generation;
  event.waitUntil((async () => {
    try {
      const response = await fetch(url.href, { credentials: "same-origin", cache: "no-store", headers: { Accept: "text/html" } });
      if (await savePage(url.href, response, started)) event.source?.postMessage({ type: "PAGE_SAVED", path: url.pathname });
    } catch { /* Keep the last successful copy when the network disappears. */ }
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method !== "GET") {
    if (!url.pathname.startsWith("/api/")) return;
    event.respondWith((async () => {
      const authChange = /^\/api\/(?:auth\/(login|verify|logout)|admin\/(login|logout))\/?$/.test(url.pathname);
      mutations += 1;
      if (authChange) await clearPages();
      try {
        // Never cache or queue writes, including login and logout.
        const response = await fetch(request);
        if (response.ok && !authChange && !unrelatedWrite(url.pathname)) {
          // Reject old in-flight saves without deleting the last usable copy.
          generation += 1;
          refreshPending = true;
        }
        return response;
      } finally {
        if (authChange) await clearPages();
        mutations -= 1;
        if (authChange) await notify({ type: "PAGES_CLEARED" });
        if (!mutations && refreshPending) {
          refreshPending = false;
          // Do not delay the API response while refreshing previously saved pages.
          event.waitUntil(refreshSavedPages(generation).catch(() => {}));
        }
      }
    })());
    return;
  }

  // Next's client router must fall back to a full document offline. Returning
  // HTML (not text/x-component) makes Next perform that navigation itself.
  if (request.headers.get("RSC") === "1") {
    event.respondWith(fetch(request).catch(() => new Response("", { headers: { "Content-Type": "text/html" } })));
    return;
  }

  if (isAsset(url)) {
    event.respondWith((async () => {
      const assets = await caches.open(ASSETS);
      const cached = await assets.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await assets.put(request, response.clone());
      return response;
    })());
    return;
  }

  if (request.mode !== "navigate") return; // API GETs, calendar tokens, photos and admin data are never cached.
  const started = generation;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.status >= 500) throw new Error("Server unavailable");
      if (isPage(url)) event.waitUntil(savePage(url.href, response.clone(), started).catch(() => {}));
      return response;
    } catch {
      const pages = await caches.open(PAGES);
      // The installed app starts at /. Reopen a saved agenda when disconnected.
      if (url.pathname === "/") {
        const keys = await pages.keys();
        const agenda = [...keys].reverse().find((key) => new URL(key.url).pathname.endsWith("/agenda"));
        const last = agenda || keys.at(-1);
        if (last) return Response.redirect(last.url);
      }
      const cached = isPage(url) && await pages.match(pageKey(url.href));
      return cached || (await (await caches.open(ASSETS)).match("/offline.html"))
        || new Response("You’re offline. Reconnect to open this page.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
