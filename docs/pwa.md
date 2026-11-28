# PWA and offline reading

Beyond the Agenda is installable from a browser on HTTPS (or localhost for development). Android browsers offer **Install app** / **Add to Home screen**. On iOS, open the site in Safari and choose **Share → Add to Home Screen**. The manifest and icons use the reusable app name rather than an event name.

The service worker runs only in a production build. Start the production Docker stack with `npm run docker:prod` to test it; `npm run docker:dev:detached` intentionally does not cache development bundles.

## Save and use pages

1. Sign in as `jana@techforward.example`.
2. Visit **Agenda**, **My day** and **Practical info** online. A short **Saved for offline reading on this device** toast confirms each save, without shifting the page header.
3. In browser DevTools, switch the network to **Offline**, then reload each URL. Navigate between Agenda, My day and Practical info using the links in the offline notice (the bottom navigation also works for saved pages).
4. The saved copies include the agenda, personal timeline and QR ticket, and venue / Wi-Fi information. They show the save time in UTC and a notice that bookings and live updates require a connection. Times use the event timezone, as shown in the saved server-rendered page.
5. Unvisited pages show an explanation instead of a browser network error. Launching the installed app at `/` offline redirects to the most recently saved agenda (or the last saved page if no agenda was saved).
6. Reconnect and choose **Try online again** to get the current app. Revisit pages to update their saved copy.

## Personal data and cache lifecycle

- Copies stay in this browser profile on this device; they can be removed by clearing the site's storage.
- Login and logout clear all saved pages, including the personal ticket. Verify by signing out, going offline and opening `/e/tech-forward/my`: the previous ticket must not appear. Sign in as Alex online and save My day to check account switching.
- Successful booking/check-in, demo-clock and other relevant writes refresh all previously saved pages in the background, keeping the last successful copies if the network fails. Questions, votes, feedback and photo writes leave saved pages alone. Login/logout still clear them immediately. Writes are never queued or replayed offline.
- Only `/e/:slug/agenda`, `/e/:slug/my` and `/e/:slug/info` are saved, at most 20 pages. Admin pages, APIs, calendar feeds and other event pages are not cached.
- Snapshots contain HTML, CSS and fonts. They intentionally omit scripts and hide buttons/forms, so offline pages are read-only and cannot hydrate outdated account or booking state. No Next.js RSC responses are stored.
- Worker upgrades remove older cache versions. Bump `VERSION` in `public/sw.js` when changing the cache format or offline shell. The worker script is served without HTTP caching.

`npm test` includes regression tests for offline copies, redirect exclusion, account-change races, failed writes, RSC fallback and offline app launch. `npm run smoke` also checks the manifest, worker, install icon and fallback page.
