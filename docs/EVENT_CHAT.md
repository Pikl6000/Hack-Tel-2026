# Event builder chat (O-12, issue #22)

Create or edit an event by talking to an AI chat. Parts: #94 (contract in `packages/shared`), #95 (backend), #96 (draft events hidden + Publish), #97 (frontend). General AI rules (provider, `generateStructured`, temporary chat sessions, 503 handling) are in [AI_CHAT.md](AI_CHAT.md).

Decisions are listed in the order they were made; a later row can replace an earlier one (marked *superseded*).

## Decisions

| Date | Decision |
|---|---|
| 2026-11-28 | **Scope: the chat builds the event "skeleton".** It can set event basics, practical info + Wi-Fi, rooms, tracks, speakers and sessions (table below). Everything that needs files or people (logo, images, floors and map, organizers, materials, photos) stays manual in the admin editor. |
| 2026-11-28 | **Two ways to get a programme, one tool:** (A) *structure*: the user pastes an existing agenda and the AI turns it into sessions without adding anything; (B) *generate*: the user describes the idea ("2 halls, 3 topics, lunch at 12") and the AI proposes session titles, descriptions, times and rooms. Both use the same `upsert_session` tool; the difference is only in the instructions. |
| 2026-11-28 | **No invented speakers.** Speakers are created only from names the user gives. A session without a speaker keeps `speakerIds` empty and the preview shows a *warning* "No speaker"; no placeholder "TBA" speaker is created. |
| 2026-11-28 | **Input is chat text only** for the hackathon (the user may paste an agenda from an email). No file upload (CSV / PDF / Excel), so no file-reading tools are needed. |
| 2026-11-28 | **Create and edit.** The chat can create a new event and also edit an existing one. |
| 2026-11-28 | **Permissions:** *creating* an event through the chat = platform admin only (as creating events today). *Editing* through the chat = platform admin or an organizer of that event. |
| 2026-11-28 | **Nothing is saved until the user confirms.** The draft lives in the temporary chat session (memory). A new event is saved with `status = draft` and published manually (#96). Edits are applied only on "Apply changes". |
| 2026-11-28 | **Safety rule for edits:** the AI never deletes a session that already has registrations; it can only report a warning. Such a session stays in the draft. |
| 2026-11-28 | **Interaction = chat + live preview** (spec below). Quick-reply buttons under AI questions are a nice-to-have, only if time is left. |
| 2026-11-28 | **#34 overlap:** the schedule generator and the session description / speaker bio texts from #34 are covered here (option B). Photo captions and tags from #34 are postponed until after the deadline. |
| 2026-11-29 | **Editing built as a second step** after creating: separate endpoints under `/api/events/:slug/ai/event-chat` (admin or the event's organizer), changes computed against the saved event, apply saves them; registrations block removal, seats block lowering capacity. |

## What the chat can create

| Part | AI? | How |
|---|---|---|
| Event basics: name, slug, start / end, timezone, venue name + address, tagline, description, brand colour, languages | yes | `set_event_fields`; the AI proposes the slug from the name and the timezone from the place; coordinates come from the address (#77) |
| Practical info sections + Wi-Fi | yes | same tool (`info[]`, `wifi`); the AI proposes the usual sections (Getting here, Help desk, …) |
| Rooms (name, capacity, floor as text) | yes | `upsert_room` / `remove_room` |
| Tracks (name, colour) | yes | `upsert_track`; colour picked by the AI |
| Speakers (name, title, company, country, bio) | yes, only from the user's input | `upsert_speaker` |
| Sessions / programme | yes (core) | `upsert_session` / `remove_session`; checked by `checkDraft` (room conflicts, capacity, outside event time, unknown room) |
| Logo, cover image, speaker photos | no | uploads in the admin editor |
| Floors and map (floor plan, room polygons, POIs) | no | needs an image; not in `DataAdapter` yet |
| Organizers / people | no | emails and rights, admin only |
| Materials, photos, NO PHOTO markers, photo import | no | after the event, manual |
| Announcements | no | live feature, not part of setup |
| Publish | no | always manual (#96) |

## Conversation flow

1. The user writes the idea or pastes an agenda. Starter suggestions are shown in an empty chat, e.g. "One-day AI conference in Bratislava on 20 May 2027 for 150 people, 2 rooms".
2. The AI fills in what it can, then asks for what is still missing: 1–3 questions at a time, first name, date, place, number of people, then rooms / tracks / programme. It proposes sensible defaults instead of asking about everything.
3. After every answer the server runs `checkDraft` and returns the draft, the list of issues and `ready` (no `missing` and no `error` issues).
4. The user keeps chatting ("move the keynote to 9:30", "add a workshop after lunch") until the preview looks right, then presses the confirm button.

The AI replies in the user's language; event content is written in English (UI and content are English only, see DESIGN.md).

## Live preview: spec for the frontend (#97)

Page: `/admin/events/new` (create, with "Create with AI" as the default when AI is available and the existing form as the other option) and an "Edit with AI" entry on the admin event page (edit). Build only from `src/components/ui/*`.

**Layout**
- Desktop: chat on the left, preview on the right, both scroll on their own.
- Phone: a `Chat / Preview` switch at the top (tabs). The Preview tab shows a badge with the number of open issues.

**Preview sections** (top to bottom; a section that is still empty shows a short grey hint, e.g. "No rooms yet")
1. **Status bar:** "Draft – not saved yet" (create) or "Unsaved changes" (edit), and the issue count.
2. **Event:** name, date + time range in the event timezone, venue, tagline, brand colour swatch.
3. **Rooms:** list with name, capacity and floor.
4. **Tracks:** colour dot + name.
5. **Speakers:** name, title, company.
6. **Programme:** grouped by time slot (like the agenda page): time, title, type, room, track colour, speakers. A session with an issue gets a red or yellow marker and the issue text.
7. **Practical info:** section titles (expand to read the text), Wi-Fi name.
8. **Issues:** grouped by severity. `error` = red (e.g. room conflict, capacity above the room), `missing` = neutral, phrased as what is still needed (e.g. "Event date"), `warning` = yellow (e.g. "No speaker", "Session with registrations cannot be deleted"). Clicking an issue scrolls to the item in the preview.

**Edit mode** additionally marks every item as **new**, **changed** or **removed** (badge + subtle background; removed items are struck through). Unchanged items can be collapsed.

**Confirm button** (sticky at the bottom of the preview, also visible on the phone Chat tab)
- Create: **"Create draft event"**, enabled only when `ready`. After success redirect to `/admin/events/<slug>/program` with a note that the event is a Draft until it is published.
- Edit: **"Apply changes"**, enabled only when `ready` and there is at least one change; a second button **"Discard"** throws the draft away.
- While disabled, a short text says why ("Fix 2 errors first").

**States and errors**
- "AI is typing…" while waiting; the input is disabled meanwhile.
- 503: "AI is not available right now" + a link to the classic form; the draft so far is kept.
- 429: "Too many messages, wait a moment".
- 409 on create (slug taken): show it as an error on the slug in the preview.
- `sessionId` is kept in `sessionStorage`; when the backend lost the session (new `sessionId` comes back), show "The conversation expired, start again".

**Nice to have:** quick-reply chips under an AI question (e.g. "100 / 200 / 500" for the number of people); tapping one sends it as the user's message.

## Contract (#94)

`packages/shared/src/event-draft.ts`:
- `EventDraftSchema`: `event` (all event fields optional, `EventDraftFields`), `rooms[]`, `tracks[]`, `speakers[]`, `sessions[]`. Every item has a temporary `key`; sessions use `roomKey`, `trackKey`, `speakerKeys` instead of ids.
- `checkDraft(draft) → DraftIssue[]` (pure, used by the backend and the preview): `missing` for name, slug, start, end, time zone, venue, at least one room and one session; `error` for an event ending before it starts, unknown room / track / speaker keys, duplicate keys, room conflicts (reported once, on the later session), session capacity above the room, sessions outside the event time; `warning` for a session without a speaker (not for breaks and networking).
- `isDraftReady(issues)`: no `missing` and no `error`.
- API types: `EventChatInput` (`{ sessionId?, message }`, up to 2000 chars so an agenda can be pasted), `EventChatResponse` (`{ sessionId, text, draft, issues, ready }`), `EventChatCommitResponse` (`{ slug }`).
- Brand colour and languages are not required in the draft; the backend fills defaults on save.

## Backend (#95)

| File | Role |
|---|---|
| `apps/backend/src/ai/event-chat.ts` | temporary sessions (memory, 2 h idle, owner = admin), the tools, the model instructions, `runEventChat` |
| `apps/backend/src/routes/event-chat.ts` | `POST /api/admin/ai/event-chat` and `POST /api/admin/ai/event-chat/:sessionId/commit` |

- **Tools:** `set_event_fields`, `upsert_room` / `remove_room`, `upsert_track`, `upsert_speaker` / `remove_speaker`, `upsert_session` / `remove_session`. Tool inputs are loose JSON (plain strings and numbers, so every provider understands them); `execute` validates with the shared Zod schemas and an invalid input goes back to the model as `{ error }`, never as a crash.
- **Context per message:** instructions + the current draft as JSON + its issues + the last 12 turns. The draft is the lasting state, so no AI summary of older turns is needed (unlike the participant chat).
- **Failure:** if the AI call fails, the draft goes back to the state before the message (tools change it in place) and the client gets a 503.
- **Commit:** only when `ready`; validates the event (`EventInput`, defaults brand colour `#e20074` and languages `EN`) and every session (`SessionInput`) before writing; then creates the event with `status: draft`, rooms, tracks, speakers and sessions (keys → real ids, times in the event zone) and closes the conversation. Until #96 is merged, a draft event is still visible to participants.
- Limits: 10 messages per admin per minute, 120 s timeout, up to 10 tool steps per message. Usage log feature name: `event-chat`.

## Editing a saved event

| Method | Path | |
|---|---|---|
| POST | `/api/events/:slug/ai/event-chat` `{ sessionId?, message }` | platform admin or an organizer of this event → `EventEditChatResponse` = `EventChatResponse` + `changes` |
| POST | `/api/events/:slug/ai/event-chat/:sessionId/apply` | saves the changes → `{ slug, applied }` |

- **Start:** the first message opens a session whose draft is the saved event (`eventToDraft`); saved items use their real id as `key`, new items get the AI's keys. A session belongs to its owner (admin or organizer) and to this event only.
- **Changes:** `diffDraft(base, draft)` → `DraftChange[]` `{ kind: new | changed | removed, section, key?, label }`; the event itself is one `changed` entry whose label lists the changed fields. The preview marks items from this list; removed items are only in `changes` (with their label), not in the draft. "Apply changes" is enabled when `ready` and `changes` is not empty.
- **Rules:** the slug cannot change; a session with registrations (incl. waitlist) cannot be removed: the tool refuses, and the response has a warning "… has N registrations and cannot be deleted"; the capacity may not drop below seats already taken (`checkDraft(draft, { booked })`).
- **Apply:** re-checks with the current registrations (409 if a session to remove got registrations meanwhile, 422 for errors or no changes), validates everything first, then updates the event, creates / updates rooms, tracks, speakers and sessions, deletes removed sessions, then removed speakers / tracks / rooms. Fields the chat does not edit are kept (session links and booking flag, room description). Participants get a live update.
- 404 unknown event or conversation, 401 not signed in, 403 not an organizer of this event, 429 over 10 messages/min, 503 without AI key.

## Frontend (#97)

| Where | Who |
|---|---|
| `/admin/events/new` → "Create with AI" (default; "Use the form" = `?mode=form`) | platform admin |
| `/admin/events/:slug/ai` ("Edit with AI" on the admin event page) | platform admin |
| `/e/:slug/admin/ai` ("Edit with AI" on Event control and the organizer Program page) | organizer of the event |

- `components/admin/event-ai-chat.tsx`: chat (`useChat` + `ChatPanel` from `components/chat`) and the confirm buttons; every answer's `{ sessionId, draft, issues, ready, changes }` is kept with the message in `sessionStorage`, so the newest answer is the current draft and a reload keeps it.
- `components/admin/event-draft-preview.tsx`: the live preview from the spec above (status bar, sections, issues that scroll to their item, new / changed / removed marks, "Only changes").
- **Apply order:** the database refuses every single session write that clashes in a room (`sessions_no_room_overlap`), so moving A into B's old slot fails until B has moved. Before the first write, apply plans the order in memory (`apps/backend/src/lib/session-write-order.ts`); when no order exists (two sessions swap their slots) it answers 409 and nothing is written or deleted. Then it deletes removed sessions and writes the rest in the planned order.
- While "Create draft event" / "Apply changes" is saving, the chat, retry and "Start over" are blocked, so the draft cannot change underneath.
