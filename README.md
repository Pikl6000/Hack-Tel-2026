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

### Docker

All you need is Docker Desktop, no Node.js on your machine.

```bash
npm run docker:dev     # = docker compose up --build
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
- **Demo clock** on Home / Now: moves the app's time before, during or after the event.
- Reset data: `curl -X POST localhost:4000/api/demo/reset` or delete `apps/backend/.data/`.

## Who works where

| Task | Where |
|---|---|
| UI, design, pages | `apps/frontend/src/app/e/[slug]/*`, `apps/frontend/src/components/*` |
| New endpoint | `apps/backend/src/routes/*` + types in `packages/shared/src/types.ts` |
| Data model | `packages/shared/src/schemas.ts` + `apps/backend/src/data/*` |
| Microsoft 365 | `apps/backend/src/data/graph-store.ts` (plan + Graph calls) |

## API (backend)

| Method | Path | |
|---|---|---|
| POST | `/api/auth/login` `{email, name?}` · `/api/auth/logout` | mock magic link (cookie) |
| GET | `/api/me` | current attendee + `calendarPath` |
| GET/POST/DELETE | `/api/me/registrations` | personal agenda (capacity, waitlist, conflicts) |
| GET | `/api/events` · `/api/events/:slug` | events · detail with rooms, tracks, speakers |
| GET | `/api/events/:slug/sessions` · `/now` | sessions with occupancy · now & next |
| GET/POST | `/api/events/:slug/announcements` | POST = organizer only |
| GET/POST | `/api/events/:slug/photos` | multipart, ≤ 4 MB (client resizes) |
| GET | `/api/photos/:id` | image proxy |
| GET | `/api/sessions/:id` · `/ics` | detail · add to calendar |
| POST | `/api/sessions/:id/checkin` | |
| GET/POST | `/api/sessions/:id/feedback` | |
| GET | `/api/calendar/:token.ics` | personal calendar feed (webcal) |
| GET/POST | `/api/demo/clock` · POST `/api/demo/reset` | demo only |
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
