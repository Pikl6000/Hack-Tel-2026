# Contributing

How the team works on this repo. If you use an AI agent, it follows [AGENTS.md](AGENTS.md). You are still responsible for what it pushes.

## The loop

1. **Pick an issue and claim it.** Pick a `priority:P0` issue first that has no assignee, and assign yourself (`gh issue edit <n> --add-assignee @me`) so nobody else starts it. Skip `needs-tenant` / `needs-ai-key` issues until that access exists. Small chore, infra or docs fixes may go without an issue.
2. **Branch off fresh `main`:**
   ```bash
   git switch main && npm run sync
   git switch -c feat/<issue>-<slug>      # or fix/… or chore/…
   ```
3. **Push early and open a draft PR** right after the first commit. Then everyone, and `npm run sync`, can see which files you are changing.
4. **Sync often:** at least before every push and every time a teammate says something got merged.
   - `npm run sync:status` shows what is new on `main`, what you need to reinstall or rebuild, and **which open PRs touch the same files as you**.
   - `npm run sync` brings it in: it merges `origin/main` into your branch, runs `npm ci` and cleans up merged branches.

   If another PR touches your files, talk to that person right away. Don't wait for the conflict. Keep changes in the shared files (`packages/shared/src/*`, `adapter.ts`, `mock-store.ts`, `seed.ts`, the README API table) small and additive.
5. **Test in your own Docker.** Run `npm run docker:dev:detached` and try the change on http://localhost:3000 with the demo accounts and the demo clock. Then run the same checks as CI:
   ```bash
   npm run lint && npm run typecheck && npm test && npm run build
   npm run docker:prod && npm run smoke && npm run docker:down
   ```
6. **Mark the PR ready for review.** The template asks for:
   - title `[<issue ID>] <issue title>`
   - what changed
   - how to test it
   - `Closes #<n>` when the PR has an issue

   Write it in Slovak.
7. **CI must be green, and one teammate approves.** The reviewer actually runs the "Ako otestovať" steps for anything user-facing.
8. **Squash and merge, then delete the branch.** One PR becomes one commit on `main`, titled with the PR title, so keep that title clean.
   - **Automatic:** once auto-merge and the ruleset are enabled for the repo (see below; without the ruleset, auto-merge would merge immediately), the author runs `gh pr merge <n> --auto --squash --delete-branch` after opening the PR. GitHub then squash-merges it and deletes the branch as soon as it is approved and CI is green.
   - **By hand:** use the **Squash and merge** button. With the settings below, GitHub then deletes the branch automatically. Until they are on, click *Delete branch* yourself.
   - Afterwards, run `npm run sync` on `main` to pull the merge and delete your local branch.

   AI agents never merge, and they turn on auto-merge only when their human asks.

Never push straight to `main`. Everything goes through a PR, even a one-line fix.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every PR and on every push to `main`:

| Job | What it checks |
|---|---|
| **Lint, typecheck, build** | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (does nothing until workspaces get tests, #12), `npm run build` |
| **Docker images + smoke test** | builds the production images once, starts `docker-compose.prod.yml`, runs [`scripts/smoke.sh`](scripts/smoke.sh) (pages, `/api` proxy, SMTP magic-link login, 401/403 checks) and Playwright E2E ([`e2e/tests`](e2e/tests)) on phone and desktop viewports: sign in → add a session → conflict → live navigation & slides → check-in → photo upload → feedback. The Playwright report is always attached as the `playwright-report` artifact. |

When a job fails, open its log on the PR's **Checks** tab. The Docker job prints container logs on failure.

To run the smoke test against any running instance: `scripts/smoke.sh https://<url>`. Add a line there when you build a key flow that must not break.

To run the E2E tests locally against your running stack (dev or prod), start the local Mailpit inbox as described in the README. For production images set `COMPOSE_PROFILES=mailpit SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_REQUIRE_TLS=false` before `npm run docker:prod`. Smoke and E2E consume real SMTP-delivered links; `MAILPIT_URL` defaults to `http://localhost:8025` and must point to that stack's test inbox. `FRONTEND_URL` must match `E2E_BASE_URL` when using another host port.

```bash
npm run e2e:install                                     # once: downloads Chromium for Playwright
npm run e2e                                             # frontend :3000, Mailpit :8025
E2E_BASE_URL=https://<url> E2E_ALLOW_REMOTE=1 npm run e2e  # only against a disposable instance
npm run e2e:report                                      # open the HTML report of the last run
```

Every login goes through the UI, a fresh SMTP message and explicit confirmation; login helpers verify that merely requesting/opening the link creates no session. The E2E suite is meant for a local or disposable test stack (non-local URLs are blocked unless `E2E_ALLOW_REMOTE=1` is set). The attendee journey registers an isolated test attendee so it never touches Jana's agenda, and tests release their session registrations and delete uploaded photos in teardown; the test attendee record and its feedback entry remain in the mock store, so run `npm run docker:reset-data` before a live demo. When a key flow or UI copy changes, update [`e2e/tests/copy.ts`](e2e/tests/copy.ts) or the relevant spec in `e2e/tests`.

## Repository settings (admin)

These enforce the rules above. They need repo admin rights (Jozef). Run them once:

```bash
# Squash merge only, PR title + description as the commit, auto-merge, delete merged branches
gh api -X PATCH repos/Pikl6000/Hack-Tel-2026 \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY \
  -F allow_auto_merge=true -F delete_branch_on_merge=true -F allow_update_branch=true

# Ruleset on main (definition in .github/ruleset-main.json)
gh api -X POST repos/Pikl6000/Hack-Tel-2026/rulesets --input .github/ruleset-main.json
```

The ruleset (`.github/ruleset-main.json`):
- **Pull request:** required, with 1 approval. Only squash merging is allowed.
- **Status checks:** **Lint, typecheck, build** and **Docker images + smoke test** must pass.
- **Branch protection:** no force pushes, no deletion of `main`.
- **Bypass:** admins only, for emergencies.

It does not require branches to be up to date before merging. With many parallel PRs that would mean endless re-runs, and CI on `main` catches the rare breakage. CI has no path filters, because a skipped required check would block docs-only PRs.

To change a setting later, use *Settings → Rules → Rulesets → main* and *Settings → General → Pull Requests*.
