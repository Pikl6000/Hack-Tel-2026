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
VERIFY="$(mktemp)"
trap 'rm -f "$JAR" "$BODY" "$VERIFY"' EXIT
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

check "home lists the events"               200 --body '/e/tech-forward' "$BASE/"
check "event page"                          200 "$BASE/e/tech-forward"
check "PWA manifest"                        200 --body '"display":"standalone"' "$BASE/manifest.webmanifest"
check "PWA service worker"                  200 --body 'SAVE_PAGE' "$BASE/sw.js"
check "PWA install icon"                    200 "$BASE/icons/icon-192.png"
check "PWA offline fallback"                200 --body 'This page isn’t saved yet' "$BASE/offline.html"
check "agenda page"                         200 "$BASE/e/tech-forward/agenda"
check "practical info page"                 200 --body 'Danube Hall' "$BASE/e/tech-forward/info"
check "API via proxy: events"               200 --body '"slug":"tech-forward"' "$BASE/api/events"
check "API via proxy: now & next"           200 "$BASE/api/events/tech-forward/now"
# Live updates: the SSE stream never ends, so curl is cut off after 2 s on purpose.
# Frames still have to arrive before the cut-off (a buffering proxy would leave the body empty).
stream="$(curl -s --max-time 2 -o "$BODY" -w '%{http_code} %{content_type}' "$BASE/api/events/tech-forward/stream" || true)"
if [[ "$stream" == "200 text/event-stream" ]] && grep -qF 'event: ready' "$BODY"; then
  echo "ok    200  realtime stream (SSE handshake)"
else
  echo "FAIL  $stream  realtime stream (SSE handshake)"; fail=1
fi
check "not signed in: /api/me is empty"     200 --body '"attendee":null' "$BASE/api/me"
check "door QR redirects when signed out"   307 "$BASE/e/tech-forward/sessions/s-5?checkin=1"
check "not signed in: organizer check-in"   401 -H 'content-type: application/json' -d '{"ticket":"TF:tech-forward:a-2"}' "$BASE/api/sessions/s-5/checkin/attendee"
check "not signed in: self check-in"        401 -X POST "$BASE/api/sessions/s-2/checkin"
check "not signed in: AI assistant"        401 -H 'content-type: application/json' -d '{"message":"What is on now?"}' "$BASE/api/chat"
check "not signed in: slides summary"      401 -X POST "$BASE/api/sessions/s-3/slides-summary"
check "not signed in: post announcement"    401 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"
check "not signed in: demo reset"           401 -X POST "$BASE/api/demo/reset"
check "not signed in: upload material"      401 -X POST "$BASE/api/events/tech-forward/materials"
check "not signed in: event builder chat"   401 -H 'content-type: application/json' -d '{"message":"hi"}' "$BASE/api/admin/ai/event-chat"
check "not signed in: event edit chat"      401 -H 'content-type: application/json' -d '{"message":"hi"}' "$BASE/api/events/tech-forward/ai/event-chat"
AUTH_MAIL_SINCE="$(node -p 'Date.now()')"
check "request attendee e-mail link"        202 -H 'content-type: application/json' -d '{"email":"jana@techforward.example"}' "$BASE/api/auth/login"
check "request does not sign in"            200 --body '"attendee":null' "$BASE/api/me"
if [[ "$fail" != 0 ]]; then exit "$fail"; fi
node scripts/mailpit-token.mjs jana@techforward.example "$AUTH_MAIL_SINCE" > "$VERIFY"
check "consume e-mailed link"                200 -H 'content-type: application/json' --data-binary "@$VERIFY" "$BASE/api/auth/verify"
check "link works only once"                 401 -H 'content-type: application/json' --data-binary "@$VERIFY" "$BASE/api/auth/verify"
check "signed in: /api/me is Jana"          200 --body 'jana@techforward.example' "$BASE/api/me"
check "set demo clock to event day"         200 --body '"at":"2027-05-12T10:40:00+02:00"' -H 'content-type: application/json' -d '{"at":"2027-05-12T10:40:00+02:00"}' "$BASE/api/demo/clock"
check "…still signed in at the demo time"   200 --body 'jana@techforward.example' "$BASE/api/me"
check "back to real time"                   200 -H 'content-type: application/json' -d '{"at":null}' "$BASE/api/demo/clock"
check "attendee self check-in (door QR)"    200 --body '"status":"checked_in"' -X POST "$BASE/api/sessions/s-2/checkin"
check "attendee cannot post announcements"  403 -H 'content-type: application/json' -d '{"title":"x","body":"x"}' "$BASE/api/events/tech-forward/announcements"
check "attendee reads announcements"       200 --body '"announcements":' "$BASE/api/events/tech-forward/announcements"
check "attendee cannot list drafts"        403 "$BASE/api/events/tech-forward/announcements/all"
check "attendee cannot reset the demo"      403 -X POST "$BASE/api/demo/reset"
check "attendee cannot delete a material"  403 -X DELETE "$BASE/api/materials/mat-2"
check "event includes speaker photoUrl"     200 --body '"photoUrl":"/images/speakers/sp-1.svg"' "$BASE/api/events/tech-forward"
check "speaker avatar asset loads"          200 --body '<svg' "$BASE/images/speakers/sp-1.svg"
check "gallery lists seeded photos"         200 --body '"id":"ph-1"' "$BASE/api/events/tech-forward/photos"
check "gallery includes availableUntil"     200 --body '"availableUntil":"2027-05-26T19:00:00+02:00"' "$BASE/api/events/tech-forward/photos"
check "seeded gallery photo loads"          200 --body 'JFIF' "$BASE/api/photos/ph-1"
check "gallery thumbnail is WebP"           200 --body 'WEBP' "$BASE/api/photos/ph-1?size=thumb"
check "materials lists the seeded deck"    200 --body '"id":"mat-2"' "$BASE/api/events/tech-forward/materials"
check "materials expose a download url"    200 --body '"url":"/api/materials/mat-2/file"' "$BASE/api/events/tech-forward/materials"
check "seeded material downloads"          200 --body 'PK' "$BASE/api/materials/mat-2/file"
check "map tile proxy rejects invalid tiles"  404 "$BASE/api/tiles/20/0/0.png"
check "attendee cannot edit the program"    403 -H 'content-type: application/json' -d '{"name":"x","capacity":10}' "$BASE/api/events/tech-forward/rooms"
check "attendee cannot run check-in scan"   403 -H 'content-type: application/json' -d '{"ticket":"TF:tech-forward:a-2"}' "$BASE/api/sessions/s-5/checkin/attendee"
check "attendee cannot open door QR page"   200 --body 'Organizers only' "$BASE/e/tech-forward/admin/qr"
check "admin API needs an admin session"    401 "$BASE/api/admin/events"
check "attendee e-mail is not an admin"     403 -H 'content-type: application/json' -d '{"email":"jana@techforward.example"}' "$BASE/api/admin/login"
AUTH_MAIL_SINCE="$(node -p 'Date.now()')"
check "request admin e-mail link"            202 -H 'content-type: application/json' -d '{"email":"admin@techforward.example"}' "$BASE/api/admin/login"
check "admin request does not sign in"      401 "$BASE/api/admin/events"
if [[ "$fail" != 0 ]]; then exit "$fail"; fi
node scripts/mailpit-token.mjs admin@techforward.example "$AUTH_MAIL_SINCE" > "$VERIFY"
check "consume admin e-mailed link"          200 -H 'content-type: application/json' --data-binary "@$VERIFY" "$BASE/api/auth/verify"
check "verification page"                    200 --body 'Confirm sign-in' "$BASE/auth/verify"
check "admin: list events"                  200 --body '"slug":"tech-forward"' "$BASE/api/admin/events"
check "admin page"                          200 "$BASE/admin"
check "program editor page"                 200 --body 'Add session' "$BASE/admin/events/tech-forward/program"
check "admin: create event with AI page"    200 --body 'Create with AI' "$BASE/admin/events/new"
check "admin: edit event with AI page"      200 --body 'Edit with AI' "$BASE/admin/events/tech-forward/ai"
check "admin: organizer photo control page" 200 --body 'Photo control' "$BASE/e/tech-forward/admin/photos"
check "admin: photo check API"              200 --body '"enabled":' "$BASE/api/events/tech-forward/photo-check"
DUP_SLUG="smoke-copy-$(date +%s)"
check "admin: duplicate event as draft"      201 --body '"status":"draft"' -H 'content-type: application/json' -d "{\"slug\":\"$DUP_SLUG\",\"name\":\"Smoke copy\",\"start\":\"2028-05-10T09:00:00+02:00\"}" "$BASE/api/admin/events/tech-forward/duplicate"
check "admin: duplicate needs a free slug"   409 -H 'content-type: application/json' -d '{"slug":"tech-forward","name":"Again"}' "$BASE/api/admin/events/tech-forward/duplicate"
check "room clash cannot be saved"          409 --body 'already booked' -H 'content-type: application/json' -d '{"title":"Clash","type":"talk","start":"2027-05-12T10:45:00+02:00","end":"2027-05-12T11:30:00+02:00","roomId":"r-alpha"}' "$BASE/api/events/tech-forward/sessions"
check "demo slides (event materials)"       200 --body "%PDF" "$BASE/slides/llm-prototype-to-production.pdf"
check "signed in: seat notifications"       200 --body '"notifications":' "$BASE/api/me/notifications"
AUTH_MAIL_SINCE="$(node -p 'Date.now()')"
check "request organizer e-mail link"       202 -H 'content-type: application/json' -d '{"email":"petra@techforward.example"}' "$BASE/api/auth/login"
if [[ "$fail" != 0 ]]; then exit "$fail"; fi
node scripts/mailpit-token.mjs petra@techforward.example "$AUTH_MAIL_SINCE" > "$VERIFY"
check "consume organizer e-mailed link"     200 -H 'content-type: application/json' --data-binary "@$VERIFY" "$BASE/api/auth/verify"
check "organizer door QR page"              200 --body '?checkin=1' "$BASE/e/tech-forward/admin/qr"
check "organizer ticket scanner page"       200 --body 'Ticket scanner' "$BASE/e/tech-forward/admin/scan"
check "organizer check-in scans ticket"     200 --body '"status":"checked_in"' -H 'content-type: application/json' -d '{"ticket":"TF:tech-forward:a-2"}' "$BASE/api/sessions/s-5/checkin/attendee"
check "sessions stats reflect check-in"     200 --body '"checkedIn":1' "$BASE/api/events/tech-forward/sessions"
check "organizer lists drafts"              200 --body '"an-1"' "$BASE/api/events/tech-forward/announcements/all"
check "organizer updates photo retention"   200 --body '"photoRetentionDays":7' -X PUT -H 'content-type: application/json' -d '{"photoRetentionDays":7}' "$BASE/api/events/tech-forward/photo-retention"
check "organizer restores photo retention"  200 --body '"photoRetentionDays":14' -X PUT -H 'content-type: application/json' -d '{"photoRetentionDays":14}' "$BASE/api/events/tech-forward/photo-retention"
check "set demo clock past retention"       200 -H 'content-type: application/json' -d '{"at":"2027-06-01T10:00:00+02:00"}' "$BASE/api/demo/clock"
check "gallery empty after retention"       200 --body '"expired":true' "$BASE/api/events/tech-forward/photos"
check "photo 404 after retention"           404 "$BASE/api/photos/ph-1"
check "reset demo clock after retention"    200 -H 'content-type: application/json' -d '{"at":null}' "$BASE/api/demo/clock"

exit "$fail"
