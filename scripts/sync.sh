#!/usr/bin/env bash
# Keeps your checkout in step with the team and warns before work collides.
#   npm run sync:status   read-only report (Claude Code also prints it at the start of every session)
#   npm run sync          also updates: fast-forwards main or merges origin/main into your branch,
#                         runs npm ci when the lockfile changed, deletes local branches whose PR was merged
# Reports:
#   - commits on origin/main you don't have yet, and which of them touch files you changed too
#   - dependency / Docker / .env.example changes that need a reinstall or rebuild
#   - other open PRs that change the same files as your branch (talk to that person before you continue)
set -uo pipefail
# English git output ("[gone]") and the same sort order for sort/comm on every OS.
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)" || exit 0

apply=false
[[ "${1:-}" == "--apply" ]] && apply=true
GH="$(command -v gh || { [[ -x "$HOME/.local/bin/gh" ]] && echo "$HOME/.local/bin/gh"; } || true)"

if ! git fetch --quiet --prune origin 2>/dev/null; then
  echo "sync: git fetch failed (offline or not signed in), skipped."
  exit 0
fi

branch="$(git rev-parse --abbrev-ref HEAD)"   # "HEAD" when detached
base="$(git merge-base HEAD origin/main)"
behind="$(git rev-list --count HEAD..origin/main)"
# Files you changed on this branch, committed or not.
mine="$( { git diff --name-only "$base" HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u | sed '/^$/d')"
incoming="$(git diff --name-only "$base" origin/main | sort -u)"

if [[ "$behind" == 0 ]]; then
  echo "sync: $branch is up to date with origin/main."
else
  echo "sync: origin/main has $behind new commit(s) that $branch does not have:"
  git log --oneline --no-decorate HEAD..origin/main | head -15 | sed 's/^/  /'
  overlap="$(comm -12 <(echo "$incoming") <(echo "$mine") | sed '/^$/d')"
  if [[ -n "$overlap" ]]; then
    echo "  You changed these files too, so merge main now to keep conflicts small:"
    echo "$overlap" | sed 's/^/    /'
  fi
fi

needs_ci=false
if [[ "$behind" != 0 ]]; then
  # Every dependency change also changes the lockfile; a scripts-only package.json edit needs no reinstall.
  grep -qE '(^|/)package-lock\.json$' <<<"$incoming" && needs_ci=true \
    && echo "  Dependencies changed: npm ci, then rebuild Docker (npm run docker:dev:detached)."
  grep -qE 'Dockerfile|docker-compose' <<<"$incoming" && echo "  Docker setup changed: rebuild (npm run docker:dev:detached)."
  grep -qE '\.env\.example$' <<<"$incoming" && echo "  .env.example changed: compare it with your local .env files."
fi

# Other open PRs touching the same files: the earliest warning that two people are on the same thing.
if [[ -n "$GH" && "$branch" != "main" && "$branch" != "HEAD" && -n "$mine" ]]; then
  others="$("$GH" pr list --state open --limit 50 --json number,title,author,headRefName,files \
    --jq ".[] | select(.headRefName != \"$branch\") | \"\(.number)\t\(.author.login)\t\(.title)\t\([.files[].path] | join(\"\\u001f\"))\"" 2>/dev/null || true)"
  while IFS=$'\t' read -r num author title files; do
    [[ -z "${num:-}" ]] && continue
    # Paths are joined with the unit separator (0x1f): some file names contain spaces.
    shared="$(comm -12 <(tr '\037' '\n' <<<"$files" | sort -u) <(echo "$mine"))"
    if [[ -n "$shared" ]]; then
      echo "sync: PR #$num ($author, \"$title\") also changes:"
      echo "$shared" | sed 's/^/    /'
      echo "  Agree with $author who changes what, or wait for #$num to merge and then run npm run sync."
    fi
  done <<<"$others"
fi

# Local branches whose remote was deleted (usually: PR squash-merged).
gone="$(git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads | awk '$2=="[gone]"{print $1}')"
current_gone=false
grep -qxF -- "$branch" <<<"$gone" && current_gone=true
if $current_gone; then
  echo "sync: the remote of your current branch $branch is gone (its PR was probably merged)."
  echo "  Don't keep working here: git switch main && npm run sync"
fi

if ! $apply; then
  [[ "$behind" != 0 ]] && ! $current_gone && echo "  Update with: npm run sync"
  [[ -n "$gone" ]] && echo "sync: local branches whose remote is gone: $(echo $gone). npm run sync deletes the merged ones."
  exit 0
fi

# --- apply ---
if [[ "$branch" == "HEAD" ]]; then
  echo "sync: detached HEAD, nothing merged. Switch to a branch first (git switch <branch>)."
  exit 1
fi
if $current_gone; then
  # Merging main here would bring in this branch's own squash commit and cause conflicts with itself.
  echo "sync: nothing merged into $branch. Switch to main first."
  exit 1
fi
if [[ "$behind" != 0 ]]; then
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    echo "sync: you have uncommitted changes. Commit (or git stash) first, then run npm run sync again."
    exit 1
  elif [[ "$branch" == "main" ]]; then
    git merge --ff-only --quiet origin/main || { echo "sync: local main has its own commits. Move them to a branch, then: git reset --hard origin/main"; exit 1; }
    echo "sync: main fast-forwarded."
  else
    # Merge, not rebase: the branch is shared on GitHub and history must not be rewritten.
    if ! git merge --no-edit --quiet origin/main; then
      echo "sync: merge conflicts. Fix the files listed by git status, then git add + git commit."
      exit 1
    fi
    echo "sync: merged origin/main into $branch. Push when your checks pass."
  fi
  if $needs_ci; then
    echo "sync: dependencies changed, running npm ci…"
    npm ci --no-audit --no-fund --loglevel=error || { echo "sync: npm ci failed, see the output above."; exit 1; }
  fi
fi

for b in $gone; do
  [[ "$b" == "$branch" ]] && continue
  pr=""
  [[ -n "$GH" ]] && pr="$("$GH" pr view "$b" --json state,headRefOid --jq '"\(.state) \(.headRefOid)"' 2>/dev/null || true)"
  # Delete only when the PR was merged AND the local branch has nothing beyond what that PR contained.
  if [[ "$pr" == "MERGED $(git rev-parse "$b")" ]]; then
    git branch -D --quiet "$b" && echo "sync: deleted local branch $b (PR merged)."
  else
    echo "sync: kept local branch $b: remote is gone, but no merged PR matches its latest commit."
  fi
done
exit 0
