# Contributing

How the team works on this repo. If you use an AI agent, it follows [AGENTS.md](AGENTS.md). You are still responsible for what it pushes.

## The loop

1. **Pick an issue.** Pick a `priority:P0` issue first and assign yourself (`gh issue edit <n> --add-assignee @me`) so nobody else starts it. Skip `needs-tenant` / `needs-ai-key` issues until that access exists. Small chore, infra or docs fixes may go without an issue.
2. **Branch off fresh `main`:**
   ```bash
   git switch main && git pull
   git switch -c feat/<issue>-<slug>      # or fix/… or chore/…
   ```
3. **Work in small commits.** Pull `main` into your branch if it gets behind (`git pull origin main`). Do it early, because `packages/shared/src/*`, `seed.ts` and the README API table conflict easily.
4. **Test in your own Docker.** Run `npm run docker:dev:detached` and try the change on http://localhost:3000 with the demo accounts and the demo clock. Then run the same checks as CI:
   ```bash
   npm run lint && npm run typecheck && npm test && npm run build
   npm run docker:prod && npm run smoke && npm run docker:down
   ```
5. **Open a PR to `main`.** The template asks for:
   - title `[<issue ID>] <issue title>`
   - what changed
   - how to test it
   - `Closes #<n>` when the PR has an issue

   Write it in Slovak. Use a draft PR while the work is still in progress.
6. **CI must be green, and one teammate approves.** The reviewer actually runs the "Ako otestovať" steps for anything user-facing.
7. **Merge with the "Squash and merge" button** and delete the branch. One PR becomes one commit on `main`, titled with the PR title, so keep that title clean. Only the reviewer or the author merges, after approval. AI agents never merge.

Never push straight to `main`. Everything goes through a PR, even a one-line fix.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every PR and on every push to `main`:

| Job | What it checks |
|---|---|
| **Lint, typecheck, build** | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (does nothing until workspaces get tests, #12), `npm run build` |
| **Docker images + smoke test** | builds the production images, starts `docker-compose.prod.yml`, runs [`scripts/smoke.sh`](scripts/smoke.sh) (pages, `/api` proxy, demo login, 401/403 checks) |

When a job fails, open its log on the PR's **Checks** tab. The Docker job prints container logs on failure.

To run the smoke test against any running instance: `scripts/smoke.sh https://<url>`. Add a line there when you build a key flow that must not break.

## Repository settings (admin)

Recommended settings for the repo owner, so the rules above are enforced and not just agreed on:

- **Ruleset on `main`:**
  - require a pull request with 1 approval
  - require the status checks **Lint, typecheck, build** and **Docker images + smoke test**
  - block force pushes and deletion
  - bypass for the admin, for emergencies only
  - no path filters on CI: a skipped required check would block docs-only PRs
- **General → Pull Requests:**
  - allow squash merging only
  - enable *Automatically delete head branches*
