# Agent instructions: Beyond the Agenda (Hack-Tel-2026)

Rules for AI coding agents and the people driving them. Claude Code loads this file through `CLAUDE.md`. Copilot (VS Code / coding agent), Cursor and Codex read `AGENTS.md` directly. With any other tool, point it at this file first. Humans: the team loop is in [CONTRIBUTING.md](CONTRIBUTING.md), and what the app does is in [README.md](README.md).

## Project in one paragraph

npm-workspaces monorepo. `apps/frontend` is Next.js 15 (App Router, Tailwind 4, shadcn/ui). `apps/backend` is a Hono API on Node. `packages/shared` holds the Zod schemas and API types that both sides import as TypeScript source. The browser talks only to the frontend. Server components call the backend through `api()` in `apps/frontend/src/lib/api.ts`, and client code calls the same-origin `/api/*` proxy. All storage goes through `DataAdapter` (`MockStore` in `apps/backend/src/data/mock-store.ts`).

## Hackathon context: what matters

This is challenge **3 "Beyond the Agenda"** of the Deutsche Telekom IT Solutions hackathon. **Coding ends Sun 29 Nov 2026, 12:00**, and after that only the demo counts. The task is to build an intuitive, interactive and reusable digital event experience, ideally with no app to download. The example event is TECH FORWARD (12 May 2027, about 200 attendees, 30 international guests, parallel breakouts).

| Judged on | Weight | What it means for your change |
|---|---|---|
| Functionality | 35 % | Core features work end to end in the demo. A finished small feature beats a half-done big one. |
| User experience | 25 % | Intuitive, accessible, mobile-first. Check it at phone width. |
| Reusability | 20 % | Event data and config stay data (seed / admin), never hard-coded for TECH FORWARD. |
| Innovation | 20 % | Meaningful extras and a clear pitch. |

The four pillars the prototype must cover:
1. **Smart agenda:** time slots, rooms, speaker profiles, session details.
2. **Live navigation:** happening now, parallel sessions.
3. **Event materials:** presentations (`slidesUrl` on sessions) and photos.
4. **Reusable design:** browser-based and easy to configure for the next event.

Priorities: `priority:P0` issues first, and never break the demo flow (`scripts/smoke.sh`, plus the demo accounts below). Leave `needs-tenant` work alone unless the human says the tenant exists.

## Everyone tests in their own Docker

Each teammate runs the app in their own Docker. Verify your change there, not only with a compiler.

| Goal | Command |
|---|---|
| Dev stack with hot reload, in the background | `npm run docker:dev:detached`. Frontend http://localhost:3000, API http://localhost:4000 |
| Logs | `docker compose logs -f backend` (or `frontend`) |
| After a `package.json` change | run `npm run docker:dev:detached` again (it rebuilds) |
| Production images, as in CI | `npm run docker:prod` (waits until healthy) |
| Smoke test against the running stack | `npm run smoke` |
| Stop / wipe mock data back to the seed | `npm run docker:down` / `npm run docker:reset-data` |

Same setup on every machine:
- **Node 22** (`.node-version`, the same as Docker and CI). fnm/nvm pick it up.
- **LF line endings** (`.gitattributes`), so scripts work on Windows too.
- **Exact dependencies:** install with `npm ci`. Use `npm install <pkg> -w @hacktel/<app>` only to add a package, and commit `package-lock.json` with it.

Demo accounts, all signed in with no password on the Sign in page:
- `jana@techforward.example`: attendee
- `alex@guest.example`: international guest
- `petra@techforward.example`: organizer
- `admin@techforward.example`: platform admin, signs in at `/admin` (not the event Sign in page)

The event is on 12 May 2027, so use the **demo clock** (Home / Now) to test anything time-based. API tests: `curl -i localhost:4000/api/...`. For signed-in calls, log in with `curl -c jar -H 'content-type: application/json' -d '{"email":"…"}' localhost:4000/api/auth/login` and then pass `-b jar`.

Before every PR, run the same checks as CI:

```bash
npm run lint && npm run typecheck && npm test && npm run build
npm run docker:prod && npm run smoke && npm run docker:down
```

## Workflow rules (non-negotiable)

1. **Work from an issue.** Read it and its comments first (`gh issue view <n> --comments`). If the acceptance criteria are unclear, ask the human and do not guess the scope. Small chore, infra or docs fixes may go without an issue.
2. **Claim it before you write code.**
   - If the issue already has an assignee who is not your human, stop and ask.
   - Otherwise assign it (`gh issue edit <n> --add-assignee @me`).
   - Right after the first commit, push and open a **draft PR**. Open PRs are how everyone (and `npm run sync`) sees which files you are changing.
3. **One issue = one branch = one PR.** Start from an up-to-date `main` (`npm run sync` on `main`), then create `feat/<issue>-<slug>`, `fix/<issue>-<slug>` or `chore/<slug>`.
4. **Sync with the team** (next section) before you start, before every push and before you open a PR.
5. **Never push to `main`, never merge, never approve, never force-push** a branch someone else works on.
   - A human teammate reviews and merges, always with **Squash and merge**, so the PR title becomes the commit on `main`.
   - Turn on auto-merge (`gh pr merge <n> --auto --squash --delete-branch`) only when your human asks.
6. **Stay in scope.** No drive-by refactors, renames, reformatting or dependency upgrades. Mention anything else you notice in the PR, or open an issue for it.
7. **Verify for real** (section above). Click through the UI for frontend work. `curl` the endpoint for API work, including the 401/403/404 cases. Write the exact steps into the PR so the reviewer can repeat them.
8. **PR in Slovak, using the template** (`.github/pull_request_template.md`).
   - Title: `[<issue ID>] <issue title>`, e.g. `[M1-13] Fotky môže pridávať len admin (organizer)`. Without an issue, use a short descriptive title.
   - The body must say that an AI agent wrote the code.
   - Linked issue: `Closes #<n>`.
9. **No secrets, no data.** Never commit `.env*` (only `.env.example`), tokens, or `apps/backend/.data/`. If you add an env var, add it to `.env.example` and to both compose files.

## Stay in sync, avoid conflicts

Everyone works on `main` at the same time, so check what teammates merged and what they are working on.

- **`npm run sync:status`** is read-only and is printed automatically at the start of every Claude Code session (`.claude/settings.json`). It shows:
  - new commits on `origin/main`, and which of them touch files you changed too,
  - whether dependencies, Docker or `.env.example` changed,
  - **other open PRs that change the same files as your branch.**
- **`npm run sync`** also updates:
  - on `main` it fast-forwards,
  - on a branch it merges `origin/main` (merge, never rebase a pushed branch),
  - it runs `npm ci` when the lockfile changed,
  - it deletes local branches whose PR was merged.

  It refuses to run with uncommitted changes. After it ran, rerun the checks, and rebuild Docker (`npm run docker:dev:detached`) if it said so.
- **If another PR touches your files, tell your human before you continue.** The two of you agree who changes what, or wait until that PR is merged. Do not quietly build a second version of the same thing.
- **Hotspot files** (`packages/shared/src/schemas.ts`, `types.ts`, `apps/backend/src/data/adapter.ts`, `mock-store.ts`, `seed.ts`, the README API table):
  - keep your edits small and *additive*: add new fields, methods and rows at the end,
  - never reorder, rename or reformat what is already there,
  - if your feature needs a contract change in `packages/shared`, consider a tiny PR with just that change first, so others can build on it.
- **Resolving a merge conflict:** keep both sides' intent, rerun `npm run typecheck` and the smoke test, and describe the resolution in the PR. If the conflict is in a teammate's feature code, ask your human. Do not pick a side on your own.

## Working with teammates' issues and PRs

Use the GitHub CLI (`gh`), which every agent here can run.

- **Find work:** `gh issue list --label priority:P0`, then `gh issue view <n> --comments`. Skip `needs-tenant` / `needs-ai-key` issues unless the human says that access exists.
- **Review a teammate's PR:**
  1. `gh pr view <n> --comments` and `gh pr diff <n>`, then `gh pr checkout <n>` and `npm run docker:dev:detached`.
  2. Run the PR's "Ako otestovať" steps and the checks above.
  3. Report what you ran and what you saw, as comments with `gh pr review <n> --comment -b "…"`. Only the human approves.
- **Address review comments on your PR:**
  1. Read both `gh pr view <n> --comments` (review summaries) and `gh api repos/{owner}/{repo}/pulls/<n>/comments` (inline comments).
  2. Fix each point, or answer why not. Push new commits and do not rewrite history.
  3. Reply in the PR with what changed.
- **Check CI:** `gh pr checks <n>`. On failure: `gh run view <run-id> --log-failed`. The Docker job prints container logs when it fails.

## Code rules

### Shared contract (`packages/shared`)
- Request/response shapes live here (`schemas.ts` for Zod, `types.ts` for DTOs). Change the type first, then let `npm run typecheck` show every place that has to follow.
- Keep it free of Node-only or browser-only APIs, because both apps import it.

### Backend (`apps/backend`)
- Routes in `src/routes/*`, mounted in `src/app.ts`. Every new endpoint also gets a row in the README API table.
- Validate bodies with `parseJson(c, Schema)`. Signal errors with `throw new HttpError(status, message)` and never return ad-hoc error JSON.
- Auth: `requireAttendee(c)` / `requireOrganizer(c)` from `src/lib/http.ts`. Check that the organizer belongs to the same event as the resource.
- **Time:** use `getNow(c).now` for anything that depends on "now" (phases, now & next, check-in windows), so the demo clock keeps working. Plain `new Date()` is fine only for `createdAt`-style timestamps.
- **Storage only through `DataAdapter`.** For a new operation, add it to `src/data/adapter.ts` and implement it in `MockStore`. `GraphStore` does not exist yet (only a plan in `graph-store.ts`, built in #16), so leave it alone. Once it exists, add a stub there too.

### Frontend (`apps/frontend`)
- Pages live under `src/app/e/[slug]/*`. Prefer server components, and use `"use client"` only for interactivity.
- Data fetching: `api()` in server code, `fetch("/api/...")` in client code. Never call `BACKEND_URL` or `localhost:4000` from the browser.
- UI: build from `src/components/ui/*` (shadcn). Add new primitives with `npx shadcn add <name>` (run in `apps/frontend`) and do not hand-roll them. A change inside `components/ui` affects the whole app, so call it out in the PR.
- Follow the Claude Design exports in `design/` and keep pages usable on a phone first. UI copy is English for now (translations are #11).

### Docker
- Keep `npm run docker:dev` and `npm run docker:prod` working. A new workspace package, env var or build step usually means a change in `apps/*/Dockerfile`, `docker/dev.Dockerfile` or `docker-compose*.yml`.
- When you add a key user flow, add a line for it to `scripts/smoke.sh`.

## When you are done

Report back to the human:
- what changed,
- how you verified it (commands and their results),
- what you did *not* verify,
- any follow-ups.

Do not claim something works if you did not run it.
