# TelekomHack — Design

Database design and user stories for event-manager.
Last updated: 2026-11-28 (brainstorm draft v5, reviewed for consistency)

## Database schema

Full documentation: [DATABASE.md](DATABASE.md). Schema (DBML, generates PostgreSQL SQL): [schema.dbml](schema.dbml).

In short (decided 2026-11-28):
- **PostgreSQL in Docker**, accessed with plain SQL generated from `schema.dbml` + `pg` in a `PostgresStore` behind the existing `DataAdapter`; `MockStore` stays as a fallback. Field names match the Zod schemas in `packages/shared`, changes are additive.
- **Files** (photos, presentations, images) live in the backend's Docker volume; the DB keeps metadata and a `storageKey`.
- **Entities:** admins (global) → events → tracks, floors + map_features (GeoJSON in floor-plan pixels for Leaflet), rooms, speakers (per event), sessions (+ session_speakers), attendees (one row per event, role attendee / speaker / organizer), registrations (bookmark, seat when `bookingRequired`, QR room entry), announcements, questions + votes, photo_imports + photos (Google Drive import, "do not photograph" review, 14-day retention), materials (PDF / PPTX, AI summaries on request), feedback.
- **Key rules:** no room double-booking (exclusion constraint), capacity + waitlist only for booking sessions, computed room status (idle / scheduled / live) and occupancy, backend-generated one-time check-in codes scanned by organizers, new events start as draft, duplication copies the whole event structure.

## User stories

Format: As a **<role>**, I want **<goal>** so that **<benefit>**.

### Roles
- **Participant**: attendee of an event, including international guests. Joins via an **event-specific URL / QR code** and creates a **basic account (name + email)**, no password or real authentication for the hackathon (decided 2026-11-28).
- **Organizer**: admin who creates and manages events, sessions, rooms and content.
- **Speaker**: not a separate user role for now; speakers are a lightweight entity managed by the organizer (O-08).

### Legend
- **Priority (MoSCoW):** **M** = Must (MVP), **S** = Should, **C** = Could, **W** = Won't (this hackathon).
- **†** = our assumption / idea, not stated in the challenge or by stakeholders.
- Phases: **Before** the event, **During** the event, **After** the event.
- **Removed IDs** (gaps are intentional): P-27, P-28 (merged into P-26), P-29 and O-25 (video recordings, out of scope).
- **Counts:** 35 participant, 31 organizer, 8 cross-cutting = **74** stories.

---

### Participant stories

#### Before the event
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| P-01 | As a participant, I want to open the event from a link or QR code **without installing an app** so that I can start right away. | Event page loads in a mobile browser; no login required to view public info. | M |
| P-02 | As a participant, I want to see the event overview (name, date, venue, description) so that I know what it is about. | Landing page shows title, date, time, venue address, short description, cover image. | M |
| P-03 | As a participant, I want to see the full agenda with time, activity and room so that I can plan my day. | Agenda lists all sessions sorted by time; each shows time range, title, room. | M |
| P-04 | As a participant, I want parallel sessions shown side by side (or grouped by time slot) so that I can choose between them. | Sessions in the same time slot are visually grouped; conflicts are obvious. | M |
| P-05 | As a participant, I want to open a session detail (description, speaker, room, time) so that I can decide whether to attend. | Session page shows description, speaker(s), room, time. | M |
| P-06 | As a participant, I want to **pseudo-register** via the event-specific URL with my **name and email** so that organizers know I'm coming and can email me later. | Opening the event URL shows a short form (name, email); creates a participant + registration for that event; no password; participant is remembered in the browser (cookie / local storage). | M |
| P-06a | As a participant, I want to wear a **physical "do not photograph me" marker** (a magenta "NO PHOTO" badge sticker with a crossed-out camera icon, worn on clothing) so that photos of me are not published in the event archive. | Physical only: no flag in registration or in the database; markers handed out at the venue; uploaded photos are checked for the marker (O-22a). | S |
| P-07 | As a participant, I want to sign up for a breakout session with limited capacity so that I get a seat. | Shows remaining seats; blocks sign-up when full; optional waitlist †. | S |
| P-08 | As a participant, I want to build **my personal agenda** (bookmark sessions) so that I only see what I plan to attend. | Bookmark toggle on sessions; "My agenda" view; bookmarks stored on my participant record. | M |
| P-09 | As a participant, I want to be warned when bookmarked sessions overlap so that I avoid conflicts. | Overlapping bookmarks are highlighted. | C |
| P-10 | As a participant, I want to add the event or a session to my calendar (`.ics`, Outlook/Google) so that I don't forget. | "Add to calendar" downloads a valid `.ics` file. | S |
| P-11 | As an international guest, I want to switch the UI language so that I understand everything. | **Not now:** the UI is English only; no translation or auto-translation for the hackathon. | W |
| P-12 | As an international guest, I want practical info (how to get there, parking, Wi-Fi, contacts, dress code) so that I can arrive easily. | "Practical info" page editable by organizer. | S |
| P-13 | As a participant, I want to see who is speaking at a session so that I know who is talking. | Minimal speaker info (name, short role/company, optional photo) on the session card and map info. | S |
| P-14 | As a participant, I want to receive an **email reminder** before the event / a bookmarked session so that I'm on time. | Email sent shortly before start to the registered email (web app, so no push notifications). | C |

#### During the event
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| P-15 | As a participant, I want to see **what is happening now and next** so that I know where to go. | "Now / Next" view based on current time. | M |
| P-16 | As a participant, I want an **interactive, multi-layer venue map** (one layer per floor) with clickable rooms so that I can find my way. | Floor switcher; clickable rooms; clicking a room shows its current/next session. Details to be discussed later. | M |
| P-17 | As a participant, I want to tap a session's room and see it highlighted on the map so that I know where it is. | Link from session → map opens the right floor with that room highlighted. | M |
| P-17a | As a participant, I want each room on the map to show its **live status** (e.g. in session / free / starting soon / full †) so that I know where to go right now. | Room colour / badge reflects the current session and time; updates without reload †. Exact statuses TBD. | M |
| P-17b | As a participant, I want to see on the map **how full each room is right now** so that I can pick a session with free seats. | Occupancy per room = participants who entered the current session via **QR entry at the room** (P-24a) vs. room capacity; before start, shows how many registered/bookmarked the session; shown as % / colour on the map. | S |
| P-18 | As a participant, I want to see facilities on the map (toilets, canteen, cloakroom, entrance) so that I find them quickly. | Points of interest shown with icons. | S |
| P-19 | As a participant, I want step-by-step directions between rooms † so that I don't get lost in a big building. | Path or text directions from A to B. | C |
| P-20 | As a participant, I want to **ask an AI chat** questions ("Where is lunch?", "What's after 11:00?") so that I get answers quickly. | Chat answers from event data (agenda, rooms, info) as **rich info cards** (session card, room card, map card) with links to the session / map. | M |
| P-20a | As a participant, I want the AI chat to **recommend sessions** ("What should I attend?") based on my interests so that I don't miss relevant talks. | Chat asks about / uses my interests and my agenda; suggests sessions as cards with "add to my agenda". Part of the general chat (X-03). | S |
| P-21 | As a participant, I want to receive live announcements (room change, delay) so that I stay up to date. | Banner / feed updated without page reload †. | S |
| P-22 | As a participant, I want to ask questions to a speaker during a session (Q&A) † so that I can participate. | Submit question; list of questions per session; optional upvotes. | C |
| P-23 | As a participant, I want to take part in live polls † so that sessions are interactive. | Organizer opens poll; participants vote; results shown. | C |
| P-24 | As a participant, I want to check in via QR code **when the event uses check-in** so that entry is fast. | Check-in is a **per-event option** (events can run with or without it); if enabled, participant gets a personal QR and is marked present when scanned. | S |
| P-24a | As a participant, I want to **scan a QR code at the room entrance** when I enter a session so that my attendance is counted. | QR per room/session; scanning marks me as attending that session; feeds room occupancy (P-17b). | S |
| P-25 | As a participant, I want to see the attendee list / network with others † so that I can meet people. | Opt-in attendee directory. | W |

#### After the event
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| P-26 | As a participant, I want to **revisit the event in the archive after it ends**, including the **photo gallery** and **presentations**, so that I can recall what happened and review the content. | Event stays accessible in archive mode; gallery grid with lightbox (within the photo retention period, O-22c); presentations downloadable per event, grouped by session where linked. (Merges former P-27 and P-28.) | M |
| P-26a | As a participant, I want an **AI-generated summary of each session** (from its slides) in the archive so that I quickly get the key points. | Summary shown on the archived session page; also available to the AI chat. | S |
| P-26b | As a participant, I want to see **until when the photos are available** so that I can view or save them in time. | Gallery shows "photos available until <date>"; after that date the gallery is empty or hidden. | S |
| P-30 | As a participant, I want to give feedback / rate sessions † so that organizers can improve. | Short form (1–5 stars + comment) per event or session. | S |
| P-31 | As a participant, I want to ask the AI chat about past content ("Which talk covered X?") so that I find materials. | Chat searches session titles, descriptions, **slide content** and AI summaries; answers with cards linking to the session / file. | S |

---

### Organizer stories

#### Before the event (setup)
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| O-01 | As an organizer, I want to log in to an admin area so that only I can manage events. | Protected admin routes; simple auth (email + password or magic link †). | M |
| O-02 | As an organizer, I want to **create an event** (name, date, venue, description, cover) so that participants can see it. | Create form; event gets a public URL / slug. | M |
| O-03 | As an organizer, I want to edit and publish/unpublish an event so that I control when it's visible. | Draft / published state. | M |
| O-04 | As an organizer, I want to add rooms / spaces of the venue so that sessions can be assigned to them. | Room CRUD (name, floor, capacity). | M |
| O-05 | As an organizer, I want to add sessions (title, time, room, speaker, description, type) so that the agenda is built. | Session CRUD; validation for start < end. | M |
| O-06 | As an organizer, I **cannot book a room that is already occupied** at that time so that there are never room conflicts. | Hard rule: saving a session whose time overlaps another session in the same room is **blocked** with an error naming the conflicting session. | M |
| O-07 | As an organizer, I want to set up a **multi-layer venue map** (floors) and place rooms on each layer so that the interactive map works. | Add floors; per floor upload a plan or draw shapes; map rooms to areas. Approach TBD (to be discussed). | M |
| O-08 | As an organizer, I want speakers as a **lightweight entity** (name, short role/company, optional photo) that I can easily attach to events and sessions so that participants see who speaks. | Speaker created once and reused across events/sessions; minimal fields. | S |
| O-09 | As an organizer, I want to edit practical info (directions, Wi-Fi, contacts, FAQ) so that guests have everything. | Rich-text / markdown page per event. | S |
| O-10 | As an organizer, I want to **duplicate an event or use a template** so that future events are quick to set up (reusability). | "Duplicate event" copies rooms, map, structure, without dates/participants. | S |
| O-11 | As an organizer, I want to **import the agenda** from a spreadsheet (CSV / Excel) so that I don't type everything manually. | Upload CSV with time, activity, room → sessions created. | C |
| O-12 | As an organizer, I want to **create an event via AI chat** ("Create TECH FORWARD on 12 May with these sessions…") so that setup is faster. | Chat drafts event basics, practical info, rooms, tracks, speakers and sessions from text (pasted agenda or a short idea); live preview with issues; nothing saved before confirmation, new events saved as Draft. Create = admin, edit via chat = admin or the event's organizer. Details: [EVENT_CHAT.md](EVENT_CHAT.md). | M |
| O-13 | As an organizer, I want to generate a QR code / share link for the event so that I can put it on posters and emails. | QR code image downloadable. | S |
| O-14 | As an organizer, I want to see registered participants (name, email) and session sign-ups so that I can plan capacity and contact them. | List + counts per session; export CSV †. | S |
| O-15 | As an organizer, I want to send an email to registered participants so that I can inform them. | Bulk email to registrations. Emails are collected now (P-06); sending is out of hackathon scope. | W |
| O-16 | As an organizer, I want to add content in multiple languages so that international guests understand. | **Not now:** content and UI in English only. | W |
| O-17 | As an organizer, I want to set the event's **logo, primary colour and secondary colour** so that the event page matches its identity. | Per-event settings: logo upload, primary + secondary colour picker; participant UI uses them. | S |

#### During the event (live)
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| O-18 | As an organizer, I want to post live announcements so that participants learn about changes. | Create announcement; shown to participants immediately. | S |
| O-19 | As an organizer, I want to change a session's time or room quickly so that the agenda stays correct. | Edit from a mobile-friendly admin view; change visible at once. | M |
| O-20 | As an organizer, I want to moderate Q&A and run polls † so that sessions are interactive. | Approve/hide questions; open/close polls. | C |
| O-21 | As an organizer, I want to **enable or disable check-in per event** and check in participants when it's enabled so that I know who came. | Event setting "check-in required"; scan participant QR / mark as present. | S |

#### After the event
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| O-22 | As an organizer, I want to **upload photos** to the event gallery so that participants can see them. | Multi-file upload; thumbnails generated. | M |
| O-22a | As an organizer, I want uploaded photos to be **automatically checked for people marked "do not photograph"** so that I don't publish them by mistake. | On upload, each photo is analysed; photos with detected markers are flagged and held back from the public gallery. Visible marker detection (approach (a), chosen). | S |
| O-22b | As an organizer, I want photos where the marker was detected to go to a **review queue** where I **keep or discard** them so that the archive respects people's wishes. | Flagged photos are hidden until reviewed; actions: keep (publish) or discard (delete). No blurring. | S |
| O-22c | As an organizer, I want to set **how long photos stay published** (retention period per event) so that they automatically disappear from the gallery afterwards. | Per-event setting (e.g. 30 days after the event †); after it expires, photos are hidden/removed from the gallery automatically. | S |
| O-22d | As an organizer, I want to **upload a photo of the "do not photograph" marker** (the sticker used at my event) so that the automatic check looks for exactly that marker. | Upload one or more reference images per event from the organizer UI; deactivate / replace them; the check (O-22a) compares photos with the active ones; flagged photos show which marker matched. | S |
| O-23 | As an organizer, I want to **link a SharePoint / OneDrive folder** so that the gallery loads automatically. | Paste folder share link → photos fetched via Graph. **Parked**, see PROJECT_NOTES.md. | C |
| O-24 | As an organizer, I want to attach presentations (PDF/PPTX) to **a specific event** (optionally to a session within it) so that participants can download them. | File upload per event, optional link to a session. | M |
| O-24a | As an organizer, I want a **session summary generated automatically** when I upload slides so that the archive is richer without extra work. | AI summary created on upload; organizer can review / edit before publishing. | S |
| O-26 | As an organizer, I want to see feedback results so that I can improve future events. | Average rating + comments per session/event. | C |
| O-27 | As an organizer, I want to mark the event as finished / archived so that the portal switches to archive mode. | Status automatically or manually changes to "past"; UI shows archive layout. | S |
| O-28 | As an organizer, I want to see basic analytics (page views, popular sessions) † so that I can measure engagement. | Simple counters / charts. | W |

---

### Cross-cutting / system stories
| ID | Story | Acceptance criteria | Priority |
|----|-------|---------------------|----------|
| X-01 | The portal is a **responsive web app (mobile first)** so that no app download is needed. | Works on phone browsers; optional PWA "add to home screen" †. | M |
| X-02 | The portal supports **multiple events** so that it is reusable for future events. | Events list; each event has its own URL; data scoped per event. | M |
| X-03 | The **AI chat has access to all event information** (agenda, sessions, rooms, speakers, map, practical info, announcements, archive incl. slide content and AI summaries) and **must answer any question about the event**. | Chat gets the full event context; answers only from that data; says "I don't know" only when the info is not in the event. | M |
| X-04 | The AI chat can **navigate** the user (open session page, highlight room on map). | Chat responses include deep links / actions. | M |
| X-05 | The UI is available in more than one language. | **Not now:** English only. | W |
| X-06 | The event page works with slow / unstable Wi-Fi † (light pages, cached agenda). | Agenda viewable offline after first load (PWA cache). | C |
| X-07 | The portal is accessible (contrast, font size, screen reader labels) †. | Basic a11y checks pass. | C |
| X-08 | Secrets and API keys are never stored in the repo. | `.env` git-ignored. | M |

### Idea: "do not photograph" check on photo upload (2026-11-28)
Participants who opt out of photos wear a **physical marker only** (no flag stored in registration), and uploaded photos are checked before they go into the archive (P-06a, O-22a, O-22b). Two possible approaches:

- **(a) Visible marker detection: CHOSEN (decided 2026-11-28).** Opted-out people wear a visible marker (a magenta "NO PHOTO" badge sticker with a crossed-out camera icon, worn on clothing). The organizer uploads a reference photo of the marker from the frontend (O-22d), and an object-detection / vision model finds that marker in the photo and flags the photo for review (keep or discard, no blurring). No biometric data, GDPR-friendly, feasible within the hackathon.
- **(b) Face matching: REJECTED.** Compare faces in photos with reference photos of opted-out attendees. This is **biometric data under GDPR Art. 9** and needs explicit consent plus secure storage, so it is riskier and will not be built.

Priority: **Should** (P-06a, O-22a, O-22b, O-22d).

### Decisions (2026-11-28)
- **Participant access:** pseudo-registration via an event-specific URL with a basic account (name + email). No real authentication in the hackathon; emails are stored so they can be used later.
- **AI chat is a Must** for the demo (participant Q&A + navigation, organizer event creation). It has access to **all event information** (incl. slide content and AI session summaries), must answer any question about the event, answers with rich info cards (session, room, map), and recommends sessions.
- **Map:** multi-layer (one layer per floor) with interactive rooms showing their live status. Details to be discussed later.
- **"Do not photograph":** physical marker only (no registration flag); detect the visible "NO PHOTO" sticker on uploaded photos; face matching rejected (GDPR Art. 9 biometric data).
- **Language:** English only for now; no translation / language switching (UI and content).
- **Rooms:** a room cannot be double-booked (hard validation).
- **Branding:** per-event logo + primary and secondary colour.
- **Flagged photos:** review queue with keep / discard only, no blurring.
- **Presentations** attach to a specific event (optionally a session).
- **Photo retention:** photos are published for a configurable period per event, then disappear from the gallery automatically.
- **Speakers:** lightweight entity, minimal info, easy to attach to events and sessions.
- **Reminders:** by email (web app).
- **AI session summaries** from slides are in scope for the archive.
- **Room occupancy:** the map shows how full each room is now, based on participants entering via QR at the room (and registrations before start).
- **Check-in:** optional, configured per event.
- **Archive** includes the photo gallery and presentations; **video recordings removed** from scope.

### Proposed MVP (hackathon scope)
Participants open the event via its URL / QR code and pseudo-register with name + email, see the agenda with parallel sessions, build a personal agenda, see "now / next", find rooms on the multi-layer map with live room status, ask the AI chat, and browse the archive (photo gallery, presentations). Organizers log in, create an event (also via AI chat) with rooms, sessions and a map, edit it live, and upload photos and slides.

MVP stories (all **Must** items): P-01–P-06, P-08, P-15, P-16, P-17, P-17a, P-20, P-26, O-01–O-07, O-12, O-19, O-22, O-24, X-01–X-04, X-08.

## Open questions
- Map details (to discuss later): which room statuses, how floors are created (floor plan image vs. drawn SVG), live updates.
