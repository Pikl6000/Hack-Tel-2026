# Database documentation

Data model of the Beyond the Agenda event portal (Hack-Tel-2026).
Status: **v7, 2026-11-28**. Schema file: [`schema.dbml`](schema.dbml). User stories: [`DESIGN.md`](DESIGN.md).

## 1. Storage

### Today (in the repo)
- There is no SQL database in the repo yet. The data model is defined by **Zod schemas** in `packages/shared/src/schemas.ts`, which both frontend and backend import.
- The backend accesses storage only through the `DataAdapter` interface (`apps/backend/src/data/adapter.ts`). Its only implementation is `MockStore`, a JSON file at `apps/backend/.data/db.json`, with photo files in `.data/photos/`. `GraphStore` (SharePoint) is a plan only.

### Target (decided 2026-11-28)
- **PostgreSQL running in Docker.** The schema is `schema.dbml`. The SQL is **hand-written** in `db/init/01_schema.sql` from `schema.dbml`; keep both in sync. `dbml2sql` (`npx -p @dbml/cli dbml2sql docs/schema.dbml --postgres`) may be used for a draft or diagram only.
  For an ER diagram, paste the file into https://dbdiagram.io.
- **Access: plain SQL (decided 2026-11-28).** The schema is `db/init/01_schema.sql`, and the backend uses `pg` (node-postgres) in a new `PostgresStore` that implements `DataAdapter` next to `MockStore` (`DATA_PROVIDER=postgres`). Routes and the frontend do not change. No ORM.
- A `postgres` service is in `docker-compose.yml` (**dev only**, host port `127.0.0.1:5433`, schema + seed from `db/init` on the first start of an empty volume; see `db/README.md`). The prod service in `docker-compose.prod.yml` and `DATABASE_URL` in `.env.example` come together with `PostgresStore`.
- **Files: Docker volume (decided 2026-11-28).** Photos, presentations and images (logo, cover, speaker photos, floor plans; stored path goes into the existing `...Url` field) are stored as files in the backend's data volume (as `MockStore` already does with `.data/photos/`), e.g. `files/photos/{eventId}/{photoId}.jpg` and `files/materials/{eventId}/{materialId}.pptx`. The database keeps only metadata and `storageKey` (the relative path). Limits: photos ≤ 10 MB (the client already resizes uploads to ≤ 4 MB), presentations ≤ 50 MB.

### Conventions
| Topic | Rule |
|---|---|
| Names | Columns use the same camelCase names as the Zod schemas. Each table maps 1:1 to a Zod type. Zod arrays (`Session.speakerIds`, `StoredQuestion.voterIds`) become join tables. |
| Changes | **Additive** only: new optional fields and new tables. Nothing existing is renamed or removed (`AGENTS.md` hotspot rule). |
| IDs | Strings with a prefix plus random hex, e.g. `reg-3f9a1c0b2d4e`. |
| Time | `timestamptz`, ISO 8601 with offset in the API. Anything that depends on "now" uses `getNow(c).now` (demo clock). |
| Scope | Everything belongs to one event (`eventId`), except `admins`. |
| Derived data | Room live status, occupancy, archive mode and photo visibility are **computed**, not stored. |
| Secrets | `token` fields are never returned by the API. |

### Notes for PostgresStore
- **`events.status` default:** the DB defaults to `draft`, but Zod treats a missing `status` as published. When migrating or mapping existing events, set `published` explicitly.
- **Types from `pg`:** `numeric` columns (`markerConfidence`) come back as strings and `timestamptz` as `Date`; convert them in the store (`Number(...)`, ISO strings).
- **Event-scoped FKs are not tied together:** `sessions.roomId`, `map_features.floorId` / `roomId`, `registrations.attendeeId` / `sessionId` could point to rows of another event. The app must check that both rows have the same `eventId` (composite FKs are possible later).

Legend: **E** = existing in `schemas.ts`, **N** = new.

## 2. Entity overview

```
admins (global) ── add organizers (attendees with role organizer) per event

events ─┬─ tracks
        ├─ floors  ── map_features  ── (room) rooms ─── sessions ─┬─ session_speakers ── speakers (per event)
        ├─ rooms                                                       ├─ registrations ── attendees
        ├─ speakers                             ├─ questions ── question_votes
        ├─ attendees                            └─ feedback
        ├─ announcements
        ├─ photo_imports ── photos ── (optional) session
        ├─ photo_markers ── (matched by) photos
        └─ materials ───────────────── (optional) session
```

| Entity | Zod schema | Status | Main stories |
|---|---|---|---|
| admins | `AdminSchema` | E | O-01, O-02 |
| events | `EventConfigSchema` | E + N fields | P-01, P-02, P-12, O-02, O-03, O-09, O-10, O-17, O-21, O-22c, O-23, O-27, X-02 |
| tracks | `TrackSchema` | E | P-03, P-04 |
| floors | – | N | P-16, O-07 |
| rooms | `RoomSchema` | E + N fields | P-16, P-17, P-17a, P-17b, O-04, O-06 |
| map_features | – | N | P-16, P-17, P-18 |
| speakers | `SpeakerSchema` | E | P-13, O-08 |
| sessions | `SessionSchema` | E + N field | P-03–P-05, P-15, O-05, O-06, O-19, P-26a |
| session_speakers | `Session.speakerIds` | E (as array) | P-05, P-13 |
| attendees | `AttendeeSchema` | E + N fields | P-06, P-24, O-14, O-21 |
| registrations | `RegistrationSchema` | E + N field | P-07, P-08, P-09, P-24a, P-17b, O-14 |
| announcements | `AnnouncementSchema` | E | P-21, O-18 |
| questions / question_votes | `QuestionSchema` / `StoredQuestion` | E | P-22, O-20 |
| photo_imports | – | N | O-23 |
| photo_markers | – | N | O-22a, O-22d |
| photos | `PhotoSchema` | E + N fields | P-26, P-26b, O-22, O-22a, O-22b, O-22c, O-23 |
| materials | – | N | P-20a, P-26, P-26a, P-31, O-24, O-24a, X-03 |
| feedback | `FeedbackSchema` | E | P-30, O-26 |
| notifications | `AttendeeNotificationSchema` | E | waitlist promotion notices |
| magic_links / auth_sessions / auth_mail_admissions | `StoredMagicLink` / `StoredAuthSession` | E | e-mail sign-in, opaque sessions, shared rate limits |

## 3. Entities

### 3.1 admins (E)
**Two levels (decided 2026-11-28, final):** **admins** are global; they create events and add **organizers** to an event. **Organizers** are attendees with `role = organizer` in that event, and manage that event's content (rooms, sessions, speakers, tracks, announcements, photos, materials, check-in scanning). This is how the existing code already works (`POST /api/admin/events/:slug/people`, `requireOrganizer`).

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| email | string | unique, lowercase | login identity |
| name | string | required | |
| token | string | unique, secret | admin session cookie |
| createdAt | timestamp | required | |

Bootstrapped from the `ADMIN_EMAILS` env var at startup.

### 3.2 events (E + N)
One event (e.g. TECH FORWARD 2027). Its public URL is `/e/{slug}`.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| slug | string | unique, `^[a-z0-9]+(-[a-z0-9]+)*$`, immutable | URL segment |
| name, tagline, description | string | name required | overview (P-02) |
| start, end | timestamp | end > start | event time window |
| timezone | string | IANA name | used for display and `.ics` |
| venue | JSON | name required | `{name, address, lat?, lng?, placeQuery?, mapUrl?, floorPlanUrl?}`; lat/lng/placeQuery come from branch `feat/49-venue-map` |
| wifi | JSON | optional | `{ssid, password}` (P-12) |
| info | JSON array | | practical info `[{title, body}]` (P-12, O-09) |
| brandColor | string | `#rrggbb` | **primary** colour (O-17) |
| languages | string[] | | kept for compatibility; English only |
| logoUrl | string | optional | O-17 |
| **status** (N) | `event_status` | default `draft` for new events (seed / existing events: `published`) | `draft` = hidden from participants (O-03), also used for events the AI chat creates (O-12); `archived` = manual archive (O-27) |
| **secondaryColor** (N) | string | optional `#rrggbb` | O-17 |
| **coverImageUrl** (N) | string | optional | P-02 |
| **checkInEnabled** (N) | boolean | default false | event-level check-in on/off (P-24, O-21) |
| **photoRetentionDays** (N) | int | default 14, ≥ 0 | days after `end` before photo files are deleted (about two weeks); null = keep (O-22c, P-26b) |
| **photoSourceUrl** (N) | string | optional | photo folder link the admin pasted (Google Drive for the demo, SharePoint later) (O-23) |
| **photoCheckEnabled** (N) | boolean | optional, default false | "additional photo control" (#89, decided 2026-11-28): every imported or uploaded photo is checked for the NO PHOTO sticker before it is published (docs/PHOTO_CHECK.md) |
| **sourceEventId** (N) | FK → events | optional | event this one was duplicated from (O-10) |
| **isTemplate** (N) | boolean | default false | templates are not listed publicly (O-10) |

### 3.3 tracks (E)
Thematic tracks with a colour for the agenda. Fields: `id`, `eventId`, `name`, `color`.

### 3.4 floors 
One map layer per floor (P-16, O-07). **Decided 2026-11-28.** Fields: `id`, `eventId`, `name`, `level` (unique per event), `planImageUrl` (**real floor plan image** in the Docker volume), `planWidth`, `planHeight` (image size in px = map bounds). Rendered with Leaflet: `L.CRS.Simple` + `L.imageOverlay(planImageUrl, [[0,0],[planHeight,planWidth]])`.
Demo data: four real open-access plans of the National Technical Library in Prague (floors 1-4, 1200 x 1200 px, `db/seed/files/floorplans/ntk-<level>.svg`), with the 6 TECH FORWARD rooms and 28 POIs traced on them. Sources and licences: `db/seed/files/ATTRIBUTION.md`. The event venue in the seed stays the fictional "Danube Hall, Bratislava" (Q26, decided 2026-11-28); the plans are illustrative only.

### 3.5 rooms (E + N/P)
Bookable spaces where sessions happen (O-04). Admin CRUD.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| eventId | FK → events | required | |
| name | string | required | |
| capacity | int | > 0 | default seat limit for its sessions |
| floor | string | optional | existing free-text label ("Floor 1") |
| **description** (N) | string | optional | how to find the room |

Live status (computed, **decided 2026-11-28**), see R3:

| Status | Meaning |
|---|---|
| `idle` | no sessions planned in this room |
| `scheduled` | sessions are planned, but nothing is running now |
| `live` | a session is running now |

### 3.6 map_features 
Active elements drawn on top of a floor plan (P-16, P-17, P-18). **Decided 2026-11-28.** For the hackathon the positions come from demo data; a drawing editor in the admin area (e.g. `leaflet-geoman`) is a later idea.

| Field | Type | Meaning |
|---|---|---|
| id | string | PK |
| floorId | FK → floors | the floor plan it is drawn on |
| kind | `map_feature_kind` | `room` (clickable, linked to a room) or `poi` (icon marker). No other clickable zones (decided). |
| roomId | FK → rooms, unique | required when `kind = room`; this is how a room knows its floor and position |
| poiKind | `poi_kind` | required when `kind = poi` (toilet, canteen, cloakroom, entrance…) |
| label | string | text on the map; rooms default to `rooms.name` |
| geometry | JSON (GeoJSON geometry) | **in image pixels of the plan, origin top-left** (x right, y down, as in any image editor). Room: `Polygon`; POI: `Point`. **Pixels, not percentages (decided):** easy to read from an image editor; if the plan image is replaced by another resolution, coordinates are rescaled using the stored `planWidth` / `planHeight`. The frontend converts a point to Leaflet `latLng = [planHeight - y, x]`. |

The API returns one GeoJSON `FeatureCollection` per floor, rendered with `L.geoJSON`. Room colour = live status + occupancy (computed, R3 / R4).

### 3.7 speakers (E)
**Decision 2026-11-28:** a speaker is a lightweight entity **within one event**. The admin creates the speaker once in the event's speaker list, then picks them from that list for each session they present. This matches the existing schema, so no change is needed.

| Field | Type | Meaning |
|---|---|---|
| id | string | PK, identity used by sessions |
| eventId | FK → events | the event's speaker list |
| name, title, company, country, bio | string | minimal profile (P-13) |
| photoUrl | string, optional | |

When an event is duplicated, its speakers are copied with new ids (R11).

### 3.8 sessions (E + N)
Agenda items: talks, workshops, breaks, etc. Admin CRUD.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| eventId | FK → events | required | |
| title, description | string | required | |
| type | `session_type` | | keynote, talk, workshop, panel, break, networking |
| start, end | timestamp | end > start | |
| roomId | FK → rooms | required | **no double-booking** (R1) |
| trackId | FK → tracks | optional | |
| speakerIds | string[] | → session_speakers | picked from the event's speakers |
| capacity | int | optional, > 0 | overrides room capacity (R2) |
| language | string | default "EN" | |
| plenary | boolean | default false | everyone attends, no registration |
| teamsJoinUrl | string | optional | |
| slidesUrl | string | optional, legacy | external link; uploaded files are in `materials` |
| recordingUrl | string | optional, legacy | video is out of scope |
| **bookingRequired** (N) | boolean | default false | seats must be booked (limited workshop). Only then does a registration take a seat and can go to the waitlist (R2) |

### 3.9 session_speakers (E as array)
Relational form of `Session.speakerIds`. PK (`sessionId`, `speakerId`), plus `sortOrder`. Both rows must belong to the same event.

### 3.10 attendees (E + N)
A participant **within one event**, created by pseudo-registration (name + email via the event URL, P-06). **Decided 2026-11-28:** the same email in two events means **two separate attendee rows**, one per event. There is no global person entity.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| eventId | FK → events | unique with email | |
| email | string | lowercase | |
| name | string | required | |
| company | string | optional | |
| country | string | required | |
| isExternal | boolean | | guest without a tenant account |
| role | `attendee_role` | | `attendee` / `speaker` / `organizer` (organizer = manages this event, added by an admin) |
| timezone | string | optional | |
| token | string | unique, secret | magic link, calendar feed |
| **checkInCode** (N) | string | unique, optional | one-time event check-in code (P-24), generated and stored by the backend, shown to the attendee as a QR |
| **checkedInAt** (N) | timestamp | optional | when the code was used (P-24, O-21); only when `event.checkInEnabled` |
| **createdAt** (N) | timestamp | optional | registration time (O-14) |

### 3.11 registrations (E + N)
Links an attendee to a session. One row covers bookmarking, seat booking, the waitlist and room entry.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| attendeeId | FK → attendees | unique with sessionId | |
| sessionId | FK → sessions | | |
| status | `registration_status` | | `going`, `waitlist`, `checked_in` |
| createdAt | timestamp | | |
| **checkedInAt** (N) | timestamp | optional | time of the QR scan at the room (P-24a) |

### 3.12 announcements (E)
Live messages from organizers (O-18, P-21). Fields: `id`, `eventId`, `message` (≤ 500), `level` (`info` / `warning`), `author`, `createdAt`.

### 3.13 questions and question_votes (E)
Session Q&A (P-22, O-20). `questions`: `id`, `sessionId`, `text` (≤ 500), `author`, `answered`, `createdAt`. Votes: one per attendee per question.

### 3.14 photo_imports (N)
One run of "import photos from a folder link" (O-23). The admin pastes a folder link, and the backend copies the photos into the Docker volume and checks each one (R6). The provider is kept abstract so SharePoint, Google Drive or a local folder can be used (Google Drive for the demo, decided 2026-11-28).

| Field | Type | Meaning |
|---|---|---|
| id | string | PK |
| eventId | FK → events | |
| provider | `photo_source` | `sharepoint`, `google_drive` or `local` |
| sourceUrl | string | folder link (or local path) |
| status | `import_status` | running, done, failed |
| photosFound, photosImported, photosFlagged | int | progress counters for the admin UI |
| **photosChecked** (N) | int | optional | photos of this import the sticker check has finished (#89) |
| **photosSkippedExisting**, **photosSkippedUnsupported**, **photosSkippedTooLarge** (N) | int | optional | files skipped because the event already has them, because they are not JPEG / PNG / WebP (or not a readable image), or because they are larger than 10 MB (#151) |
| error | string, optional | |
| startedBy | string | organizer / admin id |
| startedAt, finishedAt | timestamp | |

### 3.14a photo_markers (N)
Reference images of the "do not photograph" marker (O-22d, **decided 2026-11-28**). The organizer uploads a photo of the event's sticker from the frontend (today: a magenta "NO PHOTO" sticker with a crossed-out camera icon); the classifier compares every new photo with the event's **active** markers (R6). Several markers per event are allowed (e.g. the sticker from the front and at an angle, or a second sticker design). The image is a file in the Docker volume (`photo-markers/<eventId>/<id>.<ext>`), only metadata is in the DB.

| Field | Type | Meaning |
|---|---|---|
| id | string | PK |
| eventId | FK → events | |
| label | string (≤ 100) | e.g. "NO PHOTO sticker" |
| storageKey | string | reference image in the volume |
| contentType, sizeBytes | string, int | image/jpeg or image/png, ≤ 10 MB like photos |
| active | boolean, default true | only active markers are used; deactivate instead of delete while photos still point to it |
| uploadedBy | string | organizer / admin id |
| createdAt | timestamp | |

### 3.15 photos (E + N)
The event gallery (O-22, P-26). The file is a **copy in the Docker volume**, and the database keeps only metadata.

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| eventId | FK → events | | |
| sessionId | FK → sessions | optional | |
| uploaderId, uploaderName | string | | admin who uploaded or imported the photo |
| caption | string | optional, ≤ 200 | |
| contentType | string | | image MIME type |
| createdAt | timestamp | | |
| **source** (N) | `photo_source` | default `upload` | `upload`, `sharepoint`, `google_drive` or `local` |
| **importId** (N) | FK → photo_imports | optional | |
| **externalId** (N) | string | unique per event | file id at the provider, prevents duplicate imports |
| **storageKey** (N) | string | optional | key of the stored copy; null once the file is deleted |
| **fileDeletedAt** (N) | timestamp | optional | |
| **status** (N) | `photo_status` | default `published` | see R6 / R7 |
| **markerDetected**, **markerConfidence** (N) | boolean, 0..1 | optional | result of the "do not photograph" classifier (O-22a). The marker is a magenta "NO PHOTO" sticker with a crossed-out camera icon, worn on clothing. |
| **markerId** (N) | FK → photo_markers | optional | which reference marker matched (set together with `markerDetected = true`) |
| **reviewedBy**, **reviewedAt** (N) | string, timestamp | optional | admin decision (O-22b) |

### 3.16 materials (N)
Presentations and other files attached to an event, optionally to a session (O-24). They are uploaded **manually** by an admin and stored in file storage in their original format (PDF or PPTX).

| Field | Type | Constraints | Meaning |
|---|---|---|---|
| id | string | PK | |
| eventId | FK → events | required | |
| sessionId | FK → sessions | optional | |
| kind | `material_kind` | default `slides` | |
| title | string | required | |
| description | text | optional | short description, used for recommendations (P-20a) |
| fileName, contentType, sizeBytes | | required | original file |
| storageKey | string | required | key of the original file in file storage |
| uploaderId | string | required | organizer / admin id |
| createdAt | timestamp | | |
| extractedText | text | optional | **cache**: text the AI extracted from the PDF / PPTX the first time it was needed (X-03, P-31). Summaries themselves are not stored (R14). |

### 3.17 feedback (E)
Ratings (P-30, O-26). `id`, `sessionId`, `attendeeId`, `rating` (1–5), `comment` (≤ 1000), `createdAt`. One per attendee per session: a new rating replaces the old one.

## 4. Enums

| Enum | Values | Status |
|---|---|---|
| event_status | draft, published, archived | N |
| attendee_role | attendee, speaker, organizer | E |
| session_type | keynote, talk, workshop, panel, break, networking | E |
| registration_status | going, waitlist, checked_in | E |
| announcement_level | info, warning | E |
| photo_status | pending_check, published, flagged, discarded, expired | N |
| photo_source | upload, sharepoint, google_drive, local | N |
| import_status | running, done, failed | N |
| material_kind | slides, document, other | N |
| map_feature_kind | room, poi | N |
| poi_kind | entrance, toilet, canteen, cloakroom, info_desk, elevator, stairs, other | N |
| room status (computed) | idle, scheduled, live | not stored |

## 5. Business rules

| # | Rule | Where enforced | Stories |
|---|---|---|---|
| R1 | **No room double-booking.** Two sessions in the same room may not overlap (`a.start < b.end && b.start < a.end`). Saving is rejected with an error naming the conflicting session. Touching sessions (11:00 end / 11:00 start) are allowed. | Admin session create/update. Postgres: `EXCLUDE USING gist ("roomId" WITH =, tstzrange(start, "end") WITH &&)` (needs `btree_gist`) | O-06 |
| R2 | **Bookmark vs seat (decided 2026-11-28).** Adding a session to "my agenda" creates a registration. If `session.bookingRequired`, it also takes a seat: capacity = `session.capacity ?? room.capacity`, and when `going` + `checked_in` reaches capacity new sign-ups go to `waitlist`. Otherwise it is just a bookmark with no limit. Plenary sessions need no registration. | `register()` (exists, needs the `bookingRequired` check) | P-07, P-08 |
| R3 | **Room live status:** `live` if a session in the room runs now; else `scheduled` if the room has sessions in the event that are not running now; else `idle`. | computed | P-17a |
| R4 | **Occupancy.** Before a session starts: `going` count / capacity. While it runs: `checked_in` count / capacity. | `withStats()` (exists) | P-17b |
| R5 | **QR room entry** sets the registration to `checked_in` and fills `checkedInAt`. A walk-in without a registration gets a new row. | `checkIn()` (exists) | P-24a |
| R6 | **Photo import and review.** Admin pastes a folder link (SharePoint / Google Drive) → photo_imports row → each photo is copied to file storage as `pending_check` → the classifier compares the photo with the event's active `photo_markers` reference images → `published` (no marker) or `flagged`. Flagged photos stay hidden until the admin chooses **keep** (→ `published`) or **delete** (→ `discarded`, file deleted). Manual uploads follow the same check. No blurring. | import + review endpoints | O-22, O-22a, O-22b, O-23 |
| R7 | **Photo retention.** Photos are public while `status = published` and `now < event.end + photoRetentionDays`. After that a cleanup job deletes the files, sets `storageKey = null`, `fileDeletedAt`, `status = expired`. The gallery shows "available until <date>" before that. | gallery query + cleanup job | O-22c, P-26b |
| R8 | **Event check-in** works only when `event.checkInEnabled`. The backend generates a unique one-time `checkInCode` per attendee, shown as a QR in the participant app. An organizer scans it in the organizer part of the app; the backend sets `checkedInAt` and rejects a code that was already used. | backend + organizer scanner page | P-24, O-21 |
| R9 | **Archive mode** applies when `status = archived` or `now > event.end`. Archive content: photos imported from a folder link (Google Drive for the demo), presentations uploaded manually. | computed | O-27, P-26 |
| R10 | **Visibility.** `draft` events and templates are visible only to admins. | events API | O-03, O-10, O-12 |
| R11 | **Duplication (decided 2026-11-28)** copies the whole event **structure** so the admin only has to edit it afterwards: event settings and branding, practical info, tracks, floors, map features, photo markers, rooms, speakers and sessions (with their speaker and track links remapped to the new ids). The admin enters the new start date and every session shifts by the same offset (same times of day). **Not copied** (participant and archive data): attendees, registrations, photos, photo imports, materials, feedback, questions, announcements. The new event starts as `draft` with `sourceEventId` set. | to be added | O-10 |
| R12 | **Uniqueness:** one attendee per email per event; one feedback per attendee per session; one photo per provider file id per event. | adapter / unique indexes | P-06, P-30, O-23 |
| R13 | **Permissions.** Admins: create events, add organizers, everything. Organizers: create / update / delete content of **their** event (rooms, sessions, speakers, tracks, announcements, photos, imports, materials), moderate Q&A, see feedback, scan check-in codes. | `requireAdmin` / `requireOrganizer` (exist) | O-01–O-27 |
| R14 | **Summaries are not stored (decided 2026-11-28).** When a participant asks for a summary, the AI loads the original PDF / PPTX from file storage, extracts the text (kept in `materials.extractedText` as a cache so the file is parsed only once and the chat can search slide content) and writes the summary directly in its chat reply. | AI service | O-24a, P-26a, P-31 |

## 6. AI chat data access
Decision 2026-11-28: **no chat history is stored in the database.** Conversations are temporary chat sessions in the backend's memory (last turns + an AI summary, expire after 2 hours without activity; see docs/AI_CHAT.md). For each question the backend builds the event context from the database:

- event (overview, practical info, wifi, venue), tracks, rooms with live status and floor, map features (POIs),
- sessions with speakers and occupancy, announcements,
- materials: `description` and `extractedText` (slide text); session summaries are generated on the fly from it, not stored.

**Recommendations (P-20a), decided 2026-11-28:** no stored interests. The AI takes the titles, descriptions and topics of **current and upcoming** sessions and their material descriptions, and answers in a friendly way: "if you're into X, go to session Y in room Z". If the user's message already mentions an interest, it is taken into account.

**Semantic search (RAG), decided 2026-11-28:** Postgres with **pgvector** (dev image `pgvector/pgvector:pg16`). The backend creates the table idempotently at startup (`apps/backend/src/ai/vector-store.ts`), so existing volumes get it too:

| Column | Type | Note |
|---|---|---|
| `id` | varchar PK | `<eventId>:<sourceType>:<sourceId>:<chunkIndex>` |
| `eventId` | varchar | every search filters by it; it comes from the signed-in user, never from the model |
| `sourceType` | varchar | `material` (materials table), `slides` (PDF behind `Session.slidesUrl`, id = session id) or `session` (title + description) |
| `sourceId` | varchar | material or session id |
| `chunkIndex` | int | position of the chunk in the source |
| `content` | text | chunk text (whole slides, about 1200 characters) |
| `contentHash` | varchar | unchanged text is not embedded again |
| `embedding` | vector(1024) | bge-m3; HNSW index with cosine distance |
| `updatedAt` | timestamptz | |

Table `ai_chunks` is derived data: it is rebuilt at backend startup (and refreshed before chat answers) from `materials.extractedText`, the text of `slidesUrl` PDFs and session titles and descriptions, so it needs no backup. A Postgres volume created before the materials seed has no materials: remove it once with `docker volume rm hacktel-dev_postgres-data`.

**Event creation by chat (O-12):** the event and its sessions are saved with `status = draft`, so the organizer reviews them before publishing. No separate draft table.

## 7. Later tasks
- **Demo data (decided 2026-11-28):** create a new demo dataset at the end, after the database is built (replacing / extending `seed.ts` for Postgres), plus the demo reset.

## 7a. Out of scope / not modelled
- Polls (P-23, O-20) and email reminders (P-14): **mockup only** in the UI, no tables (decided 2026-11-28).
- Video recordings (removed), translations (English only), attendee directory (Won't), analytics (Won't), bulk email (Won't).

## 8. Open questions
Working rule: we go through these one by one. A resolved question is **removed** from this list, and its decision is recorded in the relevant section and the change log. New questions are added at the **top** of the list.

_No open questions right now (2026-11-28)._ New ones go here, at the top.

## 9. Change log
| Date | Change |
|---|---|
| 2026-11-28 | v1: documented existing model, added new fields and entities for the user stories; map marked as placeholder; AI chat without stored history, chat-created events as drafts. |
| 2026-11-28 | Open questions list expanded to Q1–Q15, with a working rule (remove when resolved, add new ones at the top). |
| 2026-11-28 | v2 (Lina's answers): target DB = Postgres in Docker; files outside the DB; admin CRUD for rooms / sessions / speakers; one organizer level (admins); room statuses idle / scheduled / live; speakers per event (global speakers and `event_speakers` dropped); photo import from SharePoint with classifier and keep / delete review (`photo_imports`, new photo fields); files deleted after retention (`expired`); presentations stored as PDF / PPTX, summaries on request (R14); recommendations from session and material descriptions, no stored interests; one-time check-in codes; polls and reminders mockup only. Resolved Q1, Q2, Q4, Q5, Q7–Q12, Q14, Q15. New: Q16–Q18. |
| 2026-11-28 | Q6 resolved: duplication copies rooms and sessions, dates shift by offset (R11). Q13 resolved: separate attendee row per event. New: Q19. |
| 2026-11-28 | Q3 note: map library is Leaflet (indoor via `L.CRS.Simple` + image overlay per floor). |
| 2026-11-28 | v3: Q16 resolved (plain SQL from DBML + `pg`, `PostgresStore`); Q17 resolved (Docker volume, photos ≤ 10 MB, presentations ≤ 50 MB); photo import provider made abstract (`sharepoint`, `google_drive`, `local`), Q18 reworded to Google Drive. |
| 2026-11-28 | Q19 resolved: duplication copies the whole structure (incl. tracks, floors, speakers), not participant / archive data (R11). |
| 2026-11-28 | Context re-check: new questions Q20–Q25 (organizer role in code, bookmark vs seat, seed/reset, check-in validation, defaults, image uploads). |
| 2026-11-28 | v4: Q20 organizers separate from admins again (admins add organizers per event, as in the code); Q21 `sessions.bookingRequired`; Q22 demo data later; Q23 backend-generated check-in code + organizer scanner; Q24 new events draft, photos 14 days; Q25 images in the volume; Q18 Google Drive for the demo. |
| 2026-11-28 | Map draft: real floor plan images; `points_of_interest` and `rooms.floorId` / `rooms.shape` replaced by one `map_features` table (GeoJSON in image pixels); positions via demo data, editor later. |
| 2026-11-28 | v5: Q3 resolved: map_features with kinds room / poi only, GeoJSON in image pixels. No open questions left. |
| 2026-11-28 | v6: AI summaries are no longer stored (removed `sessions.summary`, `materials.summary`, `materials.summaryStatus`, enum `summary_status`); the AI writes them in the chat reply, `extractedText` stays as a cache (R14). |
| 2026-11-28 | v7 (demo data): real floor plans (NTK Prague, floors 1-4) replace the placeholders, rooms and POIs traced in pixels; photo gallery with 10 CC0 conference photos (published) and 4 team photos with the "NO PHOTO" sticker (flagged, in the review queue); marker described as a magenta "NO PHOTO" sticker. New table `photo_markers` + `photos.markerId`: the organizer uploads the marker's reference photo from the frontend (O-22d). Q26 resolved the same day: the seeded venue stays "Danube Hall, Bratislava"; the NTK plans are illustrative only. |
| 2026-11-28 | Review of PR #73: docs aligned with the hand-written SQL and dev-only compose service; notes for PostgresStore (status default, numeric/Date types, event-scoped FKs). |
| 2026-11-28 | #89 NO PHOTO sticker check: `events.photoCheckEnabled` (one flag per event) and `photo_imports.photosChecked`; flow, endpoints and decisions in docs/PHOTO_CHECK.md. Implemented in `MockStore` and `PostgresStore` with the same field names. |
| 2026-11-30 | #151 photo import feedback: `photo_imports.photosSkippedExisting`, `photosSkippedUnsupported`, `photosSkippedTooLarge` (skipped files per reason, nullable, added at startup with `ADD COLUMN IF NOT EXISTS`). |
