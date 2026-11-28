# Contributing

How the team works on this repo. If you use an AI agent, it follows [AGENTS.md](AGENTS.md). You are still responsible for what it pushes.

## The loop

1. **Pick an issue.** Pick a `priority:P0` issue first and assign yourself (`gh issue edit <n> --add-assignee @me`) so nobody else starts it. Skip `needs-tenant` / `needs-ai-key` issues until that access exists.
2. **Branch off fresh `main`:**
   ```bash
   git switch main && git pull
   git switch -c feat/<issue>-<slug>      # or fix/… or chore/…
   ```
3. **Work in small commits.** Pull `main` into your branch if it gets behind (`git pull origin main`). Do it early, because `packages/shared/src/*`, `seed.ts` and the README API table conflict easily.
4. **Check locally**, the same as CI:
   ```bash
   npm run lint && npm run typecheck && npm run build
   ```
   If you touched Docker, env vars or dependencies, also run `npm run docker:prod && npm run smoke`.
5. **Open a PR to `main`.** The template asks for:
   - title `[<issue ID>] <issue title>`
   - what changed
   - how to test it
   - `Closes #<n>`

   Write it in Slovak. Use a draft PR while the work is still in progress.
6. **CI must be green, and one teammate approves.** The reviewer actually runs the "Ako otestovať" steps for anything user-facing.
7. **Squash-merge** and delete the branch. Only the reviewer or the author merges, after approval. AI agents never merge.

Never push straight to `main`. Everything goes through a PR, even a one-line fix.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every PR and on every push to `main`:

| Job | What it checks |
|---|---|
| **Lint, typecheck, build** | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (once workspaces have tests), `npm run build` |
| **Docker images + smoke test** | builds the production images, starts `docker-compose.prod.yml`, runs [`scripts/smoke.sh`](scripts/smoke.sh) (pages, `/api` proxy, demo login, 401/403 checks) |

When a job fails, open its log on the PR's **Checks** tab. The Docker job prints container logs on failure.

To run the smoke test against any running instance: `scripts/smoke.sh https://<url>`. Add a line there when you build a key flow that must not break.

## Repository settings (admin)

Recommended settings for the repo owner, so the rules above are enforced and not just agreed on:

- **Ruleset on `main`:**
  - require a pull request with 1 approval
  - dismiss stale approvals on new pushes
  - require the status checks **Lint, typecheck, build** and **Docker images + smoke test**
  - block force pushes and deletion
- **General → Pull Requests:**
  - allow squash merging only
  - enable *Automatically delete head branches*
