# Hack-Tel-2026 · Beyond the Agenda

Digital event companion for **TECH FORWARD** (12 May 2027): agenda, personal schedule, live "now & next", photos and feedback. It runs in the browser with no app to download and can be reused for future events.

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
            (server components fetch           ├─ MockStore  (now: JSON + photos in apps/backend/.data)
             the backend directly)             └─ GraphStore (later: SharePoint + Teams via Microsoft Graph)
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

Configuration: copy `apps/backend/.env.example` → `apps/backend/.env` and `apps/frontend/.env.example` → `apps/frontend/.env.local` (the defaults work without it).

### Demo

- Accounts (Sign in → quick buttons): `jana@techforward.example` (attendee), `alex@guest.example` (international guest), `petra@techforward.example` (organizer).
- **Platform admin** at `/admin`: `admin@techforward.example`. Admins create events, edit their settings and branding, add other admins and set anyone's role in an event. Extra admins can be bootstrapped with `ADMIN_EMAILS=a@x.com,b@y.com` on the backend (added at startup if missing).
- **Demo clock** on Home / Now: moves the app's time before, during or after the event.
- Reset data (organizer only): sign in as `petra@techforward.example` and use **Reset demo** under the demo clock, or delete `apps/backend/.data/`.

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
| POST | `/api/auth/login` `{email, name?, eventSlug?}` · `/api/auth/logout` | mock magic link (cookie), signs in to the event from `eventSlug` |
| GET | `/api/me` | current attendee + `calendarPath` |
| GET/POST/DELETE | `/api/me/registrations` | personal agenda (capacity, waitlist, conflicts) |
| GET | `/api/events` · `/api/events/:slug` | events · detail with rooms, tracks, speakers |
| GET | `/api/events/:slug/sessions` · `/now` | sessions with occupancy · now & next |
| GET/POST | `/api/events/:slug/announcements` | POST = organizer only |
| GET/POST | `/api/events/:slug/photos` | POST = organizer only, multipart, ≤ 4 MB (client resizes) |
| GET/DELETE | `/api/photos/:id` | image proxy · DELETE = organizer only |
| GET | `/api/sessions/:id` · `/ics` | detail · add to calendar |
| POST | `/api/sessions/:id/checkin` | |
| GET/POST | `/api/sessions/:id/feedback` | |
| GET | `/api/calendar/:token.ics` | personal calendar feed (webcal) |
| GET/POST | `/api/demo/clock` · POST `/api/demo/reset` | demo only · reset = organizer only |
| POST | `/api/admin/login` `{email}` · `/api/admin/logout` · GET `/api/admin/me` | platform admin session (separate cookie) |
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
| GET | `/health` | |

## Next: Microsoft 365

`DATA_PROVIDER=graph` + implement `GraphStore` (SharePoint lists, photo library, Teams calendar via `POST /me/events` with `isOnlineMeeting`, Teams channel notifications via a Workflows webhook). Auth: Auth.js + Microsoft Entra ID for internal staff; guests keep the magic link.
