#!/usr/bin/env bash
# Smoke test against a running app (frontend URL; the API goes through its /api proxy).
#   scripts/smoke.sh                      → http://localhost:3000
#   scripts/smoke.sh https://example.app
set -euo pipefail

BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT
fail=0

check() { # check <description> <expected status> <curl args...>
  local desc="$1" want="$2"; shift 2
  local got
  got="$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -c "$JAR" "$@")"
  if [[ "$got" == "$want" ]]; then echo "ok    $got  $desc"; else echo "FAIL  $got (want $want)  $desc"; fail=1; fi
}

check "home redirects to the event"         307 "$BASE/"
check "event page"                          200 "$BASE/e/tech-forward"
check "agenda page"                         200 "$BASE/e/tech-forward/agenda"
check "API via proxy: events"               200 "$BASE/api/events"
check "API via proxy: now & next"           200 "$BASE/api/events/tech-forward/now"
check "not signed in: post announcement"   401 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"
check "demo login"                          200 -H 'content-type: application/json' -d '{"email":"jana@techforward.example"}' "$BASE/api/auth/login"
check "signed in: /api/me"                  200 "$BASE/api/me"
check "attendee cannot post announcements"  403 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"

exit "$fail"
