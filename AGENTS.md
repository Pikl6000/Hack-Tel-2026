# Agent instructions: Beyond the Agenda (Hack-Tel-2026)

Rules for AI coding agents (Claude Code, Copilot, Cursor, Codex, …) **and** the people driving them. Humans: the team workflow is in [CONTRIBUTING.md](CONTRIBUTING.md). What the app does and how it is wired: [README.md](README.md).

## Project in one paragraph

npm-workspaces monorepo. `apps/frontend` is Next.js 15 (App Router, Tailwind 4, shadcn/ui). `apps/backend` is a Hono API on Node. `packages/shared` holds the Zod schemas and API types that both sides import as TypeScript source. The browser talks only to the frontend. Server components call the backend through `api()` in `apps/frontend/src/lib/api.ts`, and client code calls the same-origin `/api/*` proxy. All storage goes through `DataAdapter` (`MockStore` today, `GraphStore` later).

## Commands

```bash
npm install                 # once, from the repo root (never inside apps/*)
npm run dev                 # backend :4000 + frontend :3000
npm run docker:dev          # same, in Docker with hot reload
npm run lint && npm run typecheck && npm run build   # what CI runs, run it before every PR
npm run docker:prod && npm run smoke                 # production images + smoke test (CI job 2)
```

Add a dependency to one workspace: `npm install <pkg> -w @hacktel/frontend`, then commit `package-lock.json` with it.

## Workflow rules (non-negotiable)

1. **Work from an issue.** Read it and its comments first (`gh issue view <n>`). If the acceptance criteria are unclear, ask the human. Do not guess the scope.
2. **One issue = one branch = one PR.** Branch off fresh `main`: `feat/<issue>-<slug>`, `fix/<issue>-<slug>` or `chore/<issue>-<slug>`.
3. **Never push to `main`, never merge, never approve, never force-push** a branch someone else works on. A human teammate reviews and merges.
4. **Stay in scope.** No drive-by refactors, renames, reformatting or dependency upgrades. Write down anything else you notice in the PR or in a new issue.
5. **Verify before the PR.** CI commands must pass locally. Then exercise the change for real: click through the UI for frontend work, and `curl` the endpoint for API work, including the 401/403/404 cases. Write the exact steps in the PR.
6. **PR in Slovak, using the template** (`.github/pull_request_template.md`). Title: `[<issue ID>] <issue title>`, e.g. `[M1-13] Fotky môže pridávať len admin (organizer)`. The body must contain `Closes #<n>` and say that an AI agent wrote the code.
7. **No secrets, no data.** Never commit `.env*` (only `.env.example`), tokens, or `apps/backend/.data/`. If you add an env var, add it to `.env.example` and to the compose files.

## Code rules

### Shared contract (`packages/shared`)
- Request/response shapes live here (`schemas.ts` for Zod, `types.ts` for DTOs). Change the type first, then let `npm run typecheck` show every place that has to follow.
- Keep it free of Node-only or browser-only APIs, because both apps import it.

### Backend (`apps/backend`)
- Routes in `src/routes/*`, mounted in `src/app.ts`. Every new endpoint also gets a row in the README API table.
- Validate bodies with `parseJson(c, Schema)`. Signal errors with `throw new HttpError(status, message)` and never return ad-hoc error JSON.
- Auth: `requireAttendee(c)` / `requireOrganizer(c)` from `src/lib/http.ts`. Check that the organizer belongs to the same event as the resource.
- **Time:** use `getNow(c).now` for anything that depends on "now" (phases, now & next, check-in windows), so the demo clock keeps working. Plain `new Date()` is fine only for `createdAt`-style timestamps.
- **Storage only through `DataAdapter`.** For a new operation, add it to `src/data/adapter.ts`, implement it in `MockStore`, and add a `GraphStore` stub that throws "not implemented".

### Frontend (`apps/frontend`)
- Pages live under `src/app/e/[slug]/*`. Prefer server components, and use `"use client"` only for interactivity.
- Data fetching: `api()` in server code, `fetch("/api/...")` in client code. Never call `BACKEND_URL` or `localhost:4000` from the browser.
- UI: build from `src/components/ui/*` (shadcn). Add new primitives with `npx shadcn add <name>` (run in `apps/frontend`) and do not hand-roll them. A change inside `components/ui` affects the whole app, so call it out in the PR.
- Follow the design tokens/exports in `design/` and keep pages usable on a phone first. UI copy is English for now (translations are #11).

### Docker
- Keep `npm run docker:dev` and `npm run docker:prod` working. A new workspace package, env var or build step usually means a change in `apps/*/Dockerfile` or `docker-compose*.yml`.

## When you are done

Report back to the human: what changed, how you verified it (commands and their results), what you did *not* verify, and any follow-ups. Do not claim something works if you did not run it.
