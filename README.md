# Eventy · Beyond the Agenda (Hack-Tel-2026)

> **Browser-first, reusable digital event companion** built for Challenge 3 (**Beyond the Agenda**) of the Deutsche Telekom IT Solutions Hackathon — showcased with **TECH FORWARD** (12 May 2027). No app download required.

![Eventy — TECH FORWARD event overview](docs/images/event-home.png)

## What is Eventy?

**Eventy** guides attendees, international guests, organizers, and platform admins through the full lifecycle of an event — **before, during, and after** — directly in the mobile or desktop browser, and is ready to reuse for the next conference with zero hard-coded event data.

### Key capabilities

- **Smart agenda & personal schedule:** Parallel tracks, room capacities, overlap warnings, automatic waitlists with seat-opened notifications, speaker profiles, and rotatable `webcal://` / `.ics` calendar sync.
- **Live navigation & foyer TV mode:** Time-aware home screen (*Countdown → Happening Now & Next → Post-event recap*), real-time room occupancy, QR check-in, Live Q&A, and instant **Server-Sent Events (SSE)** updates across phones and the dedicated `/display` foyer screen.
- **Built for international guests & unreliable Wi-Fi:** Event-time vs. local-time toggle, **EN / SK** localization, Light / Dark mode, auto-geocoded venue maps (Google Maps / Apple Maps / Waze), and **offline-ready PWA** snapshots of Agenda, My Day (QR ticket), and Practical Info.
- **Evie — AI Event Assistant (RAG + tool calling):** Answers natural-language questions about sessions, rooms, practical info, and **PDF presentation slides** (`pgvector`), returning backend-verified clickable cards plus on-demand AI slide summaries.
- **Privacy-first "NO PHOTO" AI photo moderation:** Import event photos from a shared Google Drive folder (or upload directly). A vision model checks every photo against a physical **"NO PHOTO"** sticker before publication and holds matches in an organizer review queue — **no facial recognition or biometric data**, with configurable post-event photo retention.
- **Event materials & post-event archive:** Session-organized photo gallery with lightbox, PDF/PPTX presentation uploads and downloads, and session ratings with live organizer analytics.
- **Multi-event reusability & AI Event Builder:** Create, duplicate, brand, and publish events in `/admin` — or spin up and edit an entire event through chat with live side-by-side preview and automatic conflict checks.

![Eventy — Smart agenda with track filters and timezone toggle](docs/images/event-agenda.png)

### Tech stack

- **Frontend:** Next.js 15 (App Router, React 19), Tailwind CSS 4, shadcn/ui, Leaflet + OpenStreetMap, PWA Service Worker
- **Backend & Contract:** Hono on Node.js 22, TypeScript 5, Zod 4 (`packages/shared`), Server-Sent Events, Sharp, `unpdf`, Nodemailer (+ Mailpit in dev)
- **Database & AI:** PostgreSQL 16 + `pgvector`, Vercel AI SDK (`@ai-sdk/openai-compatible` — chat/tools, embeddings, vision)
- **Infrastructure & QA:** Docker & Docker Compose (dev + prod stacks), Playwright E2E, Node test runner, smoke test suite

---

## Structure

```
apps/
  frontend/   Next.js 15 + Tailwind + shadcn/ui     → http://localhost:3000
  backend/    Hono API on Node (TypeScript)         → http://localhost:4000
packages/
  shared/     Zod schemas, API types, time helpers (used by both)
docs/
  claude-design-prompt.md
```

```
Browser ──► frontend :3000 ──/api/* proxy──► backend :4000 ──► DataAdapter
            (server components fetch           ├─ PostgresStore (Docker default: PostgreSQL + files in DATA_DIR)
             the backend directly)             ├─ MockStore     (local/unit tests: JSON + files in apps/backend/.data)
                                               └─ GraphStore    (later: SharePoint + Teams via Microsoft Graph)
```

- **Frontend** has no database access. It only calls the backend HTTP API. The browser goes through the `/api/*` proxy (`apps/frontend/src/app/api/[...path]/route.ts`, backend address from `BACKEND_URL` at runtime), so it stays on the same origin and the session cookie just works.
- **Backend** owns the data and the business logic: capacity, waitlist, conflicts, .ics export. All storage goes through `DataAdapter`.
- **Shared** is the API contract. If you change a type there, TypeScript flags every place that needs updating on both sides.

## Getting started

```bash
npm install
npm run dev            # backend + frontend together
```

Each part can also run on its own:

```bash
npm run dev:backend    # API only on :4000
npm run dev:frontend   # UI only on :3000 (needs a running backend, see BACKEND_URL)
```

Other commands: `npm run build`, `npm run typecheck`, `npm run lint`.

Working in the team: `npm run sync:status` shows what teammates merged and which open PRs touch your files, and `npm run sync` brings it in. See [CONTRIBUTING.md](CONTRIBUTING.md).

### Docker

All you need is Docker Desktop, no Node.js on your machine.

```bash
npm run docker:dev     # = docker compose up --build
npm run docker:dev:detached   # same in the background (waits until ready), handy for AI agents
```

**Dev** (`docker-compose.yml`): code from `apps/` and `packages/` is mounted into the container and changes hot-reload. Frontend: http://localhost:3000, API: http://localhost:4000. Re-run with `--build` only after a `package.json` change.

```bash
npm run docker:prod    # = docker compose -f docker-compose.prod.yml up --build -d
```

**Prod-like** (`docker-compose.prod.yml`): optimized images (`apps/*/Dockerfile`). Only the frontend is published (port 3000); it proxies `/api/*` to the backend inside the Docker network. Use this to check that the build will work when deployed.

| Command | What it does |
|---|---|
| `npm run docker:down` | stops both stacks |
| `npm run docker:reset-data` | stops them and deletes the data volume (fresh seed on next start) |
| `docker compose logs -f backend` | backend logs |

Mock data lives in the Docker volume `backend-data` and survives restarts. A single image can also be built on its own: `docker build -f apps/backend/Dockerfile .` (always from the repo root).

Configuration for native dev: copy `apps/backend/.env.example` → `apps/backend/.env` and `apps/frontend/.env.example` → `apps/frontend/.env.local`. Start a local SMTP inbox, or configure an SMTP service. Docker reads overrides from the shell or a root `.env` (never commit it).

The backend validates its environment at startup (`apps/backend/src/lib/env.ts`) and exits with code 1 instead of booting half-configured. A malformed value (a non-numeric `API_PORT`, an unknown `DATA_PROVIDER`, an invalid `DEMO_NOW`, a `MAP_TILE_URL` without `{z}`/`{x}`/`{y}`…) or `DATA_PROVIDER=graph` without the `AZURE_*` credentials prints `Invalid environment configuration:` followed by every offending variable by name — also visible in the container output (`docker compose logs backend`). Later-usability settings stay request-time on purpose: without SMTP the API still boots and sign-in returns 503.

### Demo

- Accounts (enter the e-mail, then open the received link and confirm sign-in): `jana@techforward.example` (attendee), `alex@guest.example` (international guest), `petra@techforward.example` (organizer).
- **Platform admin** at `/admin`: `admin@techforward.example`. Admins create events, edit their settings and branding, add other admins and set anyone's role in an event. Extra admins can be bootstrapped with `ADMIN_EMAILS=a@x.com,b@y.com` on the backend (added at startup if missing).
- **Demo clock** on Home / Now: moves the app's time before, during or after the event.
- Reset data (organizer only): sign in as `petra@techforward.example` and use **Reset demo** under the demo clock, or delete `apps/backend/.data/`. Reset invalidates sessions and outstanding sign-in links; request a new link to sign in again. Mail admission limits are kept until their window ends.

### E-mail sign-in

There is no immediate/demo login bypass, including `/admin`. Dev Docker includes **Mailpit** at http://localhost:8025: submit one of the demo addresses, open the message there, follow its link and click **Confirm sign-in**. SMTP delivers the same message to a real mailbox when configured with your provider.

For production, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` (a verified sender), `SMTP_USER`, `SMTP_PASSWORD`, and `FRONTEND_URL` (one trusted public frontend URL). STARTTLS is required by default; for port 465 set `SMTP_SECURE=true`. Never use `SMTP_REQUIRE_TLS=false` with a remote mail server. An unconfigured or failed SMTP service returns 503 and cannot sign anyone in. Native dev defaults in `.env.example` target a separately running Mailpit on localhost:1025.

For a local production-image smoke test with the test inbox:

```bash
export COMPOSE_PROFILES=mailpit SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_REQUIRE_TLS=false
npm run docker:prod
npm run smoke
npm run docker:down
```

The smoke test reads received links from `MAILPIT_URL` (default http://localhost:8025); it needs Node 22. Mailpit is local test infrastructure, bound to loopback, and is enabled in the production compose file only with its explicit profile. Do not expose its inbox publicly. On shared machines use a unique `COMPOSE_PROJECT_NAME` plus `FRONTEND_PORT`, `BACKEND_PORT`, `MAILPIT_PORT`, `FRONTEND_URL` and `MAILPIT_URL` to isolate a worktree's stack.

Links contain a random 256-bit secret in the URL fragment (not server access logs), expire after 15 minutes, and can be consumed once via POST. A confirmation button prevents mail scanners that only open links from consuming them. Only hashes are persisted through `DataAdapter`. Sessions last 14 days, use independent random credentials, and logout revokes them; old demo/QR/calendar credentials are no longer login cookies. Existing browsers need to sign in again. Deleted admins cannot verify outstanding links. The demo clock (`getNow`) also controls link/session expiry, so keep its value consistent while testing sign-in.

Sign-in admission is reserved **before** account lookup/creation, across both login endpoints and all events. `AUTH_MAIL_EMAIL_LIMIT` defaults to 20 requests per submitted address and `AUTH_MAIL_GLOBAL_LIMIT` to 300 total requests per 15 real minutes. Completed logins do not bypass mail-abuse limits, but repeated demos are no longer capped at three sign-ins; tune these server settings for the expected event traffic. The global ceiling bounds abuse even when every request uses a different address. Limits use an infrastructure timer, so changing the demo clock or resetting demo data does not reset them. SMTP/lookup failures also spend a reservation. MockStore admission counters reset on API process restart and are per-process; a public multi-instance deployment needs shared admission plus a trusted ingress rate limit. We do not trust client-supplied forwarding/IP headers as an identity.

The prototype deliberately keeps the existing `404 needsName` registration flow and admin `403` error for usability. These responses reveal whether an address is registered/an admin; public production hardening should replace them with generic acceptance responses and a separate registration flow. Verification requires JSON and rejects cross-origin/browser cross-site submissions, preventing a simple cross-site form from consuming a link.

`MockStore` provides atomic consumption inside one API process and persists across restarts. Multi-instance deployments still require a shared adapter with atomic token consumption (the planned GraphStore is not implemented).

### Venue map pin

Admins enter only the venue address. When an event is saved, the API looks the address up with OpenStreetMap Nominatim (no API key) and stores `venue.lat`/`venue.lng`, so the attendee map works without anyone typing coordinates. Coordinates typed under "Adjust the map pin" always win. An address that is not found, or a geocoder that is down, never blocks saving: the event is stored without a pin and the admin is told. Lookups run only on save, one per second at most, and are cached in memory. `GEOCODER_URL=off` disables them (offline demo).

Map tiles are proxied through the API (`/api/tiles/{z}/{x}/{y}.png`), because tile.openstreetmap.org blocks browsers that send no Referer (strict privacy settings, blockers). The API fetches each tile once with its own User-Agent and caches it, as the OSM tile usage policy asks. Set `OSM_USER_AGENT` to your app name and contact for production, and `MAP_TILE_URL` to a tile server meant for production traffic.

## Who works where

Team workflow (issues → branch → PR → CI → review): [CONTRIBUTING.md](CONTRIBUTING.md). Rules for AI coding agents: [AGENTS.md](AGENTS.md).

| Task | Where |
|---|---|
| UI, design, pages | `apps/frontend/src/app/e/[slug]/*`, `apps/frontend/src/components/*` |
| New endpoint | `apps/backend/src/routes/*` + types in `packages/shared/src/types.ts` |
| Data model | `packages/shared/src/schemas.ts` + `apps/backend/src/data/*` |
| Microsoft 365 | `apps/backend/src/data/graph-store.ts` (plan + Graph calls) |

## API (backend)

| Method | Path | |
|---|---|---|
| POST | `/api/auth/login` `{email, name?, eventSlug?, next?}` · `/api/auth/logout` | requests e-mailed link (202, no session); unknown e-mail needs name (404); 429 on configured admission limits; SMTP failure 503 |
| GET | `/api/me` | current attendee + `calendarPath` |
| GET/POST/DELETE | `/api/me/registrations` | personal agenda (capacity, waitlist, conflicts) |
| GET | `/api/events` · `/api/events/:slug` | events · detail with rooms, tracks, speakers |
| GET | `/api/events/:slug/sessions` · `/now` | sessions with occupancy · now & next |
| GET/POST | `/api/events/:slug/announcements` | POST = organizer only · pinned first, drafts and future `publishAt` hidden |
| GET | `/api/events/:slug/announcements/all` | organizer only · includes drafts and scheduled |
| PUT/DELETE | `/api/events/:slug/announcements/:id` | organizer only · edit or delete an announcement |
| GET | `/api/events/:slug/stream` | Server-Sent Events feed, public · `ready` handshake, then `announcement`/`sessions`/`photos`/`event`/`reset` events · heartbeat every 20 s |
| GET/POST | `/api/events/:slug/photos` | GET = published photos + `{availableUntil, expired}` (empty once retention expires on `getNow(c)`) · POST = organizer of the event or platform admin (#141), multipart JPEG/PNG/WebP ≤ 10 MB (client resizes); stored as WebP ≤ 1600 px; with photo control on, checked for the NO PHOTO sticker (#89) |
| GET/DELETE | `/api/photos/:id` | photo file · `?size=thumb` = WebP preview ≤ 640 px · unpublished photos only for the event's organizer or a platform admin, else 404 · DELETE = organizer or platform admin |
| GET/POST | `/api/events/:slug/materials` | GET = presentations of a published event, public (#125) · POST = organizer only, multipart PDF/PPTX ≤ 50 MB with optional `sessionId`/`title`/`description`/`kind`; magic bytes decide the type, 400 wrong type or empty, 413 too large |
| GET | `/api/materials/:id/file` | presentation download, always `Content-Disposition: attachment` (#125) · 404 for drafts unless organizer or admin |
| DELETE | `/api/materials/:id` | organizer only (#125) · removes the file and the record |
| GET | `/api/tiles/:z/:x/:y.png` | venue map tile proxy (OpenStreetMap, cached) · 404 = invalid tile, 503 = tile server down |
| GET | `/api/sessions/:id` · `/ics` | detail · add to calendar |
| POST | `/api/sessions/:id/checkin` | attendee self check-in (e.g. room-door QR); walk-in / waitlist only while a seat is free, else 409 `details.reason` `full` / `waitlist` |
| POST | `/api/sessions/:id/checkin/attendee` | organizer check-in `{ticket?, attendeeId?}` (`TF:<slug>:<id>`, ID or e-mail); same seat rule, 409 when full |
| GET/POST | `/api/sessions/:id/feedback` | |
| GET | `/api/calendar/:token.ics` | personal calendar feed (webcal) using the attendee's dedicated rotatable calendar token |
| POST | `/api/me/calendar/rotate` | signed-in attendee (#30) · issue a new calendar feed token (`{calendarPath}`); invalidates the previous link immediately |
| GET/POST | `/api/demo/clock` · POST `/api/demo/reset` | demo only · reset = organizer only |
| POST | `/api/admin/login` `{email, next?}` · `/api/admin/logout` · GET `/api/admin/me` | requests admin e-mailed link (202); non-admin 403; separate session cookie after verification |
| GET/POST/DELETE | `/api/admin/admins` · `/api/admin/admins/:id` | admin only · cannot remove yourself |
| GET/POST | `/api/admin/events` | admin only · list with counts · create (slug must be free) |
| GET/PUT | `/api/admin/events/:slug` | admin only · edit settings and branding (slug stays) |
| GET/POST | `/api/admin/events/:slug/people` | admin only · people in the event · add person with role (or change role of existing e-mail) |
| PATCH | `/api/admin/events/:slug/people/:id` `{role}` | admin only · attendee / speaker / organizer |
| POST/PUT/DELETE | `/api/events/:slug/rooms` · `/rooms/:id` | program editor: event organizer or admin · unique name · DELETE blocked while sessions use the room |
| POST/PUT/DELETE | `/api/events/:slug/tracks` · `/tracks/:id` | program editor · DELETE blocked while sessions use the track |
| POST/PUT/DELETE | `/api/events/:slug/speakers` · `/speakers/:id` | program editor · DELETE blocked while the speaker has sessions |
| POST/PUT/DELETE | `/api/events/:slug/sessions` · `/sessions/:id` | program editor · 409 on room clash, seats > room capacity or outside the event · DELETE also drops its registrations, Q&A and feedback |
| GET · POST | `/api/me/notifications` · `/api/me/notifications/:id/dismiss` | signed-in attendee · "a seat opened up" after a waitlist promotion · dismissed ones never come back · 404 for someone else's |
| POST | `/api/auth/verify` `{token}` | consume e-mailed token and issue opaque session cookie (200); expired/used/unknown token 401; malformed token 422; cross-site/non-JSON confirmation 403 |
| POST | `/api/chat` `{sessionId?, message}` | AI assistant (#23): signed-in attendee, own event only · `{sessionId, text, cards}` (docs/AI_CHAT.md) · temporary in-memory chat session, nothing stored in the DB · 503 without AI key, 429 over 20 questions/min |
| POST | `/api/ai/test` `{topic?}` | organizer only (#21) · end-to-end AI check: talk idea as JSON validated by the shared Zod schema, plus model, time and token usage · 503 without AI key, on timeout or invalid output · 429 over 10/min |
| GET | `/api/ai/usage` | organizer only · AI calls, tokens and estimated cost per feature since the backend started |
| POST | `/api/admin/ai/event-chat` `{sessionId?, message}` · POST `/api/admin/ai/event-chat/:sessionId/commit` | admin only (#95) · event builder chat: AI fills a draft through tools → `{sessionId, text, draft, issues, ready}`; nothing stored until commit, which creates the event with `status: draft` (201 `{slug}`) · 404 unknown / expired session, 409 slug taken, 422 draft not ready, 429 over 10/min, 503 without AI key (docs/EVENT_CHAT.md) |
| POST | `/api/events/:slug/ai/event-chat` `{sessionId?, message}` · POST `/api/events/:slug/ai/event-chat/:sessionId/apply` | admin or organizer of the event · edit chat: draft starts from the saved event, response adds `changes` (new / changed / removed); apply saves them (`{slug, applied}`) · sessions with registrations are never removed (409) · 404, 422 no changes / errors, 429, 503 (docs/EVENT_CHAT.md) |
| GET/PUT | `/api/events/:slug/photo-check` `{enabled}` | organizer · "additional photo control" flag + sticker photos (#89, docs/PHOTO_CHECK.md) |
| GET/POST | `/api/events/:slug/photo-markers` (multipart `file`, `label?`) · PATCH `/api/photo-markers/:id` `{active?, label?}` · GET `/api/photo-markers/:id/image` | organizer · reference photos of the NO PHOTO sticker |
| POST/GET | `/api/events/:slug/photo-imports` `{sourceUrl?, sessionId?}` · GET `/api/events/:slug/photo-imports/:id` | organizer or platform admin · import from a shared Google Drive folder or `local:<folder>` into the whole-event album or a session album (`404` for unknown session), checked when the control is on · 202 + progress |
| POST/GET | `/api/events/:slug/photo-checks` · POST `/api/photos/:id/recheck` | organizer · AI sticker check of waiting photos (background) / of one photo |
| GET | `/api/events/:slug/photos/review` · POST `/api/photos/:id/review` `{decision: keep\|delete}` | organizer · review queue (flagged + unchecked) and decision; delete removes the file, keeps the record |
| PATCH | `/api/admin/events/:slug/status` `{status}` | admin only (#96) · `draft` / `published` / `archived`; draft events return 404 on public/attendee APIs except for admins and the event's organizers |
| POST | `/api/admin/events/:slug/duplicate` `{slug, name, start?}` | admin only (O-10, #128) · copies settings, tracks, rooms, speakers and sessions as a new draft (`sourceEventId`), dates moved by `start - source.start`; no attendees, registrations, photos, slides or announcements · 201 / 409 taken slug / 404 |
| GET | `/api/events/:slug/photos/all` · PATCH `/api/photos/:id/moderation` `{action: hide\|approve}` | organizer or platform admin (#29, #141) · list published + hidden photos; hide/approve a photo without deleting its file; uploads verify magic bytes and enforce 20 uploads/min per user (429) |
| PUT | `/api/events/:slug/photo-retention` `{photoRetentionDays}` | organizer (#126) · set days after `event.end` before photos expire and their files are deleted; returns `{photoRetentionDays, availableUntil}` |
| POST | `/api/sessions/:id/slides-summary` `{locale?}` | signed-in attendee (#126) · on-demand AI summary + key takeaways of the session's PDF slides (never stored) · 404 without slides, 422 non-PDF, 429 over 10/min, 503 without AI key |
| GET | `/health` | |

## Next: Microsoft 365

`DATA_PROVIDER=graph` + implement `GraphStore` (SharePoint lists, photo library, Teams calendar via `POST /me/events` with `isOnlineMeeting`, Teams channel notifications via a Workflows webhook). Auth: Auth.js + Microsoft Entra ID for internal staff; guests keep the magic link.

## Deploy (Vercel)

Two Vercel projects deploy from this repo with the Vercel CLI (no Git integration, so commits do not trigger deploys):

| Project | Root directory | URL |
|---|---|---|
| `hack-tel-2026-frontend` | `apps/frontend` (Next.js) | https://hack-tel-2026-frontend.vercel.app |
| `hack-tel-2026-backend` | `apps/backend` (`npm run build:vercel` → one Vercel Function, see `tsup.vercel.config.ts`) | https://hack-tel-2026-backend.vercel.app |

Run from the repo root after `npx vercel login`, backend first:

```bash
VERCEL_ORG_ID=team_elfAzRHMUSot62yDAsWczge1 VERCEL_PROJECT_ID=prj_kR5s7CyVSRpMsRLAO3JoBgHVNg5l npx vercel deploy --prod
VERCEL_ORG_ID=team_elfAzRHMUSot62yDAsWczge1 VERCEL_PROJECT_ID=prj_76etoMANIsUr9EoaM39sChSyJ1ed npx vercel deploy --prod
```

Env vars are set in the Vercel projects: frontend `BACKEND_URL`; backend `FRONTEND_URL`, `DATA_PROVIDER=mock`, `DATA_DIR=/tmp/hacktel-data`. On Vercel the mock data lives in `/tmp`, so it is per instance and resets to the seed whenever an instance restarts. Good enough for a demo, not for the real event.
