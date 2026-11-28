#!/usr/bin/env bash
# Smoke test against a running app (frontend URL; the API goes through its /api proxy).
# Works against both Docker stacks (docker:dev and docker:prod) and a deployed URL.
#   scripts/smoke.sh                      → http://localhost:3000
#   scripts/smoke.sh https://example.app
# Production sets a Secure session cookie: use localhost or https, not a plain-http IP.
set -euo pipefail

BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
JAR="$(mktemp)"
BODY="$(mktemp)"
trap 'rm -f "$JAR" "$BODY"' EXIT
fail=0

# check <description> <expected status> [--body <text the response must contain>] <curl args...>
# The 30 s timeout leaves room for the dev server compiling a page on its first hit.
check() {
  local desc="$1" want="$2"; shift 2
  local needle=""
  if [[ "${1:-}" == "--body" ]]; then needle="$2"; shift 2; fi
  local got
  got="$(curl -s --max-time 30 -o "$BODY" -w '%{http_code}' -b "$JAR" -c "$JAR" "$@" || true)"
  if [[ "$got" != "$want" ]]; then
    echo "FAIL  $got (want $want)  $desc"; fail=1
  elif [[ -n "$needle" ]] && ! grep -qF -- "$needle" "$BODY"; then
    echo "FAIL  $got, body lacks \"$needle\"  $desc"; fail=1
  else
    echo "ok    $got  $desc"
  fi
}

check "home redirects to the event"         307 "$BASE/"
check "event page"                          200 "$BASE/e/tech-forward"
check "agenda page"                         200 "$BASE/e/tech-forward/agenda"
check "API via proxy: events"               200 --body '"slug":"tech-forward"' "$BASE/api/events"
check "API via proxy: now & next"           200 "$BASE/api/events/tech-forward/now"
check "not signed in: /api/me is empty"     200 --body '"attendee":null' "$BASE/api/me"
check "not signed in: post announcement"    401 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"
check "demo login"                          200 -H 'content-type: application/json' -d '{"email":"jana@techforward.example"}' "$BASE/api/auth/login"
check "signed in: /api/me is Jana"          200 --body 'jana@techforward.example' "$BASE/api/me"
check "attendee cannot post announcements"  403 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"
check "event includes speaker photoUrl"     200 --body '"photoUrl":"/images/speakers/sp-1.svg"' "$BASE/api/events/tech-forward"
check "speaker avatar asset loads"          200 --body '<svg' "$BASE/images/speakers/sp-1.svg"
check "gallery lists seeded photos"         200 --body '"id":"ph-seed-1"' "$BASE/api/events/tech-forward/photos"
check "seeded gallery photo loads"          200 --body '<svg' "$BASE/api/photos/ph-seed-1"
check "demo reset restores seed"            200 --body '"ok":true' -X POST "$BASE/api/demo/reset"
check "seeded gallery photo loads post-reset" 200 --body '<svg' "$BASE/api/photos/ph-seed-1"

exit "$fail"
