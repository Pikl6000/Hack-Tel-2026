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

- **Frontend** has no database access. It only calls the backend HTTP API. The browser goes through the `/api/*` proxy in `next.config.ts`, so it stays on the same origin and the session cookie just works.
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
