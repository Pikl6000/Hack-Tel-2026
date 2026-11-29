# AI assistant for participants

Issue #23, branch `feat/23-ai-chat`. Backend code: `apps/backend/src/ai/*`, route `apps/backend/src/routes/chat.ts`, contract `packages/shared/src/chat.ts`.

The event builder chat for organizers (O-12, #22) has its own doc: [EVENT_CHAT.md](EVENT_CHAT.md).

Decisions are listed in the order they were made; a later row can replace an earlier one (marked *superseded*).

## Decisions

| Date | Decision |
|---|---|
| 2026-11-28 | **Stack:** Vercel AI SDK (`ai`) with an OpenAI-compatible provider (`@ai-sdk/openai-compatible`). Base URL, key and model names come from env variables (`AI_*`), never from the repo. |
| 2026-11-28 | **Models:** chat `deepseek-v4.1-flash` (fallback `gpt-oss-120b`), embeddings `bge-m3` (1024 dimensions). |
| 2026-11-28 | **Tool calling + RAG:** structured data (agenda, sessions, rooms with live status and occupancy, speakers, practical info, announcements, personal agenda, materials) comes from tools over `DataAdapter`; slide text and session descriptions are searched by meaning (RAG). |
| 2026-11-28 | **Vector database:** Postgres + pgvector, table `ai_chunks` (see docs/DATABASE.md §6), not an in-memory index. |
| 2026-11-28 | **Security:** the event id always comes from the signed-in attendee, never from the request or the model; every tool and every vector search is bound to that event. Tool results and slide text are treated as data, not instructions. |
| 2026-11-28 | ~~**No stored history:** the client sends up to 10 recent turns.~~ *Superseded by "Temporary chat sessions" below.* Still valid: **slide summaries are never stored**, they are written in the answer from the cached slide text. |
| 2026-11-28 | **One endpoint only:** `POST /api/chat`. No status endpoint (the client reacts to 503) and no reindex endpoint. |
| 2026-11-28 | **Automatic index refresh:** at startup and before answers (at most once a minute per event), the backend compares content hashes and embeds only new or changed chunks; stale chunks are deleted. |
| 2026-11-28 | **Cards:** the model picks only card type + id through the `show_cards` tool; the backend drops unknown ids and fills in the card data (below). |
| 2026-11-28 | **No streaming for now:** the answer is returned in one response; streaming can come later. |
| 2026-11-28 | **Two slide sources, one search:** presentations exist both as `Session.slidesUrl` (PDF links, what the UI shows today) and in the Postgres `materials` table (target design, not shown in the UI yet). The assistant indexes both: text of `slidesUrl` PDFs is extracted with `unpdf` (local `/slides/…` files from the frontend's `public/` folder or `SLIDES_DIR`, or `https://` PDFs), `materials` use their cached `extractedText`. Whether `materials` are shown in the UI for the demo is a team decision. |
| 2026-11-28 | **Temporary chat sessions (no database):** follow-up questions (and later the event-creation chat, O-12) need the context of earlier messages. Considered: (a) the client resends the history, (b) conversations stored in Postgres, (c) temporary sessions in the backend's memory. Chosen **(c)**: the client sends only `{ sessionId?, message }`; the backend keeps the last turns word for word and folds older ones into a short **AI-written summary** (fewer tokens for long conversations). Nothing is written to the database, so no participant conversations are kept: a session expires after 2 hours without activity (max 5000 sessions) and is lost on a backend restart, then the client simply gets a new session. Limits: one backend instance only (several would need a shared store such as Redis). For event creation by chat the lasting state is the draft event in the database (`status = draft`), not the conversation. |
| 2026-11-28 | **AI infrastructure (#21):** one provider module (`apps/backend/src/ai/config.ts`), swappable through env variables. Structured data from the model only through `generateStructured` (`ai/structured.ts`): JSON-schema structured output (`supportsStructuredOutputs`, needed with this provider: without it the schema was ignored) and validation against a Zod schema from `packages/shared` (`ai.ts`). |
| 2026-11-28 | **Errors:** every AI failure becomes a 503 with a message an organizer can act on (no key, timeout with the limit in seconds, rejected key, provider rate limit, output in an unexpected format). The backend always starts without a key. |
| 2026-11-28 | **Usage log:** every AI call (chat, chat summary, embeddings, structured calls) logs one line with model, time, input/output and reasoning tokens; totals per feature since startup at `GET /api/ai/usage`. Cost is an estimate only when `AI_PRICE_INPUT_PER_1M` / `AI_PRICE_OUTPUT_PER_1M` are set. In memory, nothing stored. |
| 2026-11-28 | **Organizer endpoints `/api/ai/*`:** organizer only (`requireOrganizer`), 10 requests per minute per organizer; for now `POST /api/ai/test` (end-to-end check) and `GET /api/ai/usage`. Later AI features for organizers (e.g. the event-builder chat) go under the same prefix and use `generateStructured`. |

## Endpoint

`POST /api/chat`, signed-in attendee (session cookie).

| | |
|---|---|
| Body | `{ sessionId?: string (UUID), message: string (1–1000 chars) }`. Omit `sessionId` for a new conversation; send the returned one with every follow-up. |
| 200 | `{ sessionId, text, cards }` (below). An unknown, expired or someone else's `sessionId` starts a new conversation (a new `sessionId` comes back); it never continues another person's chat. |
| 401 | not signed in |
| 422 | invalid body (also a `sessionId` that is not a UUID) |
| 429 | more than 20 questions per minute per attendee |
| 503 | no AI key configured, or the provider failed (the question is not added to the session) |

How the context is built (`apps/backend/src/ai/chat-sessions.ts`): the model gets the instructions, the summary of older turns (if any) and up to the last 10 turns word for word. When a session has more than 10 turns, the oldest are summarized in the background after the answer (the next question waits for it), keeping the last 6. `AI_DEBUG=1` logs each new summary.

Env variables (root `.env` for docker compose, `apps/backend/.env` for native dev, both git-ignored; see the `.env.example` files): `AI_BASE_URL`, `AI_API_KEY`, `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIM`, `DATABASE_URL`. Without `DATABASE_URL` the chat works without slide search.

## AI infrastructure (#21)

| File | Role |
|---|---|
| `apps/backend/src/ai/config.ts` | provider (OpenAI-compatible), models, env variables, `aiEnabled()` / `ragEnabled()` |
| `apps/backend/src/ai/structured.ts` | `generateStructured({ feature, schema, instructions, prompt, timeoutMs? })` → `{ object, model, ms, usage }`; `toHttpError()` maps AI failures to 503 |
| `apps/backend/src/ai/usage.ts` | `recordUsage()` log line + totals, `usageReport()` |
| `apps/backend/src/ai/rate-limit.ts` | `createRateLimiter(limit, windowMs)` per attendee, real clock |
| `packages/shared/src/ai.ts` | Zod schemas and types of the organizer AI endpoints |

Organizer endpoints (signed-in organizer of the event):

| Method | Path | Response |
|---|---|---|
| POST | `/api/ai/test` `{ topic? }` (default "zero trust security") | `{ result: { title, abstract, tags, durationMinutes }, model, ms, usage: { inputTokens, outputTokens, costUsd } }`: a talk idea, validated by `AiTalkIdeaSchema` |
| GET | `/api/ai/usage` | `{ since, pricesConfigured, total, features: [{ feature, calls, failed, inputTokens, outputTokens, costUsd, totalMs }] }` |

Status codes: 401 not signed in, 403 not an organizer, 422 invalid body, 429 more than 10 per minute, 503 no key / timeout / provider failure / invalid output.

New AI feature checklist: put its Zod schema in `packages/shared`, call `generateStructured` with a `feature` name (shows up in the usage log), protect the route with `requireOrganizer` (or `requireAttendee` for participants) and a rate limiter, and add the endpoint to the README API table.

Measured on 2026-11-28 with `deepseek-v4.1-flash`: `POST /api/ai/test` about 3–4 s, ~65 input and ~400 output tokens (most of them reasoning); a chat question about 4 s and ~11 000 input tokens, because tool results go back to the model (worth watching if costs matter).

## Answer cards

The assistant answers with Markdown text plus up to **8 cards** about the things the answer mentions. Cards make the answer clickable and keep it honest: the model only chooses a card **type** and an **id**, and the backend checks that the id exists in the user's event and fills in the card's `data` from the event data. The model never writes card content, so a card cannot show something the event does not contain.

### Response shape

`POST /api/chat` returns:

```jsonc
{
  "sessionId": "3f6c…", // send it with the next message
  "text": "The keynote starts at 09:30 in the Main Hall…", // Markdown, in the language of the question
  "cards": [
    { "type": "session", "id": "s-1", "data": { /* see below */ } }
  ]
}
```

- Cards come in the order the model picked them, without duplicates.
- Unknown ids are dropped on the server, so `cards` can be empty.
- Times are ISO strings with offset. The frontend formats them in the event time zone, as everywhere else in the app.
- `href` is a relative link inside the event (`/e/<slug>/…`), ready for `<Link>`.

The contract lives in `packages/shared/src/chat.ts` (`ChatCardSchema` for what the model picks, `ChatCardView` / `ChatResponse` for what the client gets).

### Card types

#### `session`
A session from the agenda: talk, keynote, workshop, panel, networking or break.

| Field | Type | Note |
|---|---|---|
| `title` | string | |
| `type` | `keynote` \| `talk` \| `workshop` \| `panel` \| `break` \| `networking` | |
| `start`, `end` | ISO string | |
| `status` | `upcoming` \| `live` \| `ended` | computed from the demo clock |
| `room` | `{ id, name, floor? }` | |
| `track` | `{ name, color }` \| absent | |
| `speakers` | `{ id, name }[]` | |
| `language` | string | e.g. `EN` |
| `plenary` | boolean | for everyone, no registration |
| `seats` | `{ going, capacity }` | |
| `hasSlides`, `hasRecording` | boolean | |
| `href` | string | `/e/<slug>/sessions/<id>` |

Typical questions: "What's on now?", "Find talks about AI", "When is the keynote?"

#### `room`
A room with its live status.

| Field | Type | Note |
|---|---|---|
| `name` | string | |
| `floor` | string \| absent | |
| `directions` | string \| absent | how to find it, e.g. "next to the lifts" |
| `capacity` | number | |
| `status` | `live` \| `scheduled` \| `idle` | something runs now / later today / nothing more |
| `now` | `{ sessionId, title, end, checkedIn, capacity }` \| absent | the session running now and how full the room is |
| `next` | `{ sessionId, title, start }` \| absent | |
| `href` | string | `/e/<slug>/info#rooms` |

Typical questions: "Where is Room Beta?", "Is the main hall full?"

#### `speaker`
A speaker profile.

| Field | Type | Note |
|---|---|---|
| `name` | string | |
| `title`, `company`, `country` | string | |
| `photoUrl` | string \| absent | |
| `sessions` | `{ id, title, start }[]` | |
| `href` | string | `/e/<slug>/speakers` |

Typical questions: "Who is speaking about zero trust?", "Where does Anna talk?"

#### `announcement`
A message from the organizers.

| Field | Type | Note |
|---|---|---|
| `message` | string | |
| `level` | `info` \| `warning` | warning = highlight it |
| `createdAt` | ISO string | |

Typical questions: "Any changes to the programme?", "What did the organizers announce?"

#### `material`
A presentation or other file in the event archive.

| Field | Type | Note |
|---|---|---|
| `title` | string | |
| `description` | string \| absent | |
| `kind` | `slides` \| `document` \| `other` | |
| `fileName` | string | |
| `session` | `{ id, title }` \| absent | absent = event-level material |
| `href` | string \| absent | session page when the material belongs to a session |

Typical questions: "Summarize the slides about cats", "Where can I find the presentations?"

#### `info`
A practical info entry of the event (`EventConfig.info`, e.g. "Getting here", "Accessibility"). It has no id, so the card uses the entry's `title`: `{ "type": "info", "title": "Getting here", "data": … }`.

| Field | Type | Note |
|---|---|---|
| `title` | string | |
| `body` | string | |
| `href` | string | `/e/<slug>/info` |

Typical questions: "How do I get there from the airport?", "Is the venue step-free?", "What's the wifi?" (wifi is answered in the text, not as a card)

### Rules for the model

- Use cards only for items the answer is about, at most 8, most relevant first.
- Use ids exactly as returned by the tools. Never invent ids.
- No card when the question is not about event data or the answer is "I don't know".
- Summaries of slides are written in `text`; the `material` card only links the source. Summaries are never stored.

### Frontend notes

- Render each card type as its own small component; ignore unknown types so new types do not break older clients.
- Cards are compact and tappable on a phone; the whole card is the link (`href`).
- `session` and `room` cards can show a live badge from `status`.

## Trying it out

1. Put `AI_BASE_URL` and `AI_API_KEY` into the root `.env` (git-ignored, see `.env.example`).
2. Start Postgres with pgvector: `docker compose up -d --wait postgres`. A volume created before the materials seed has no materials; remove it once with `docker volume rm hacktel-dev_postgres-data` (then the seed runs again).
3. Ask from the terminal, without the UI (the questions of one call share one chat session, like follow-ups in the app):

```bash
npm run ai:ask -w @hacktel/backend -- "What's on now?" "And what's next in Room Alpha?"
```

The script runs the real `POST /api/chat` in-process as `jana@techforward.example` at the demo time 12 May 2027 10:40 (`ASK_AT`, `ASK_EMAIL` change that) on a throwaway copy of the demo data. On the first run it embeds the slides and sessions (a few seconds).

In the full Docker stack (`npm run docker:dev:detached`) the endpoint is `POST /api/chat` with the session cookie from signing in.

## Frontend

The attendee sees an **Ask** button on every event page (above the bottom nav on phones, bottom right on desktop). It opens the assistant in a sheet: full screen on phones, a side panel on desktop. Signed-out visitors get a sign-in button instead of the composer.

| File | What it is |
|---|---|
| `apps/frontend/src/components/chat/use-chat.ts` | **Reusable** hook for any endpoint with the `{ sessionId?, message } → { sessionId, text, … }` shape: keeps `sessionId` and the messages in `sessionStorage`, maps 401 / 422 / 429 / 503 to error states, offers `retry()` and `reset()`. `toExtra` keeps extra data with each answer; `onResponse` gets the full response. |
| `apps/frontend/src/components/chat/chat-panel.tsx` | **Reusable** chat UI: message log, "Thinking…", errors with retry, starter questions, composer (Enter sends, Shift+Enter adds a line). `renderExtra` draws anything under an answer; `footer` replaces the composer. It fills its container. |
| `apps/frontend/src/components/chat/markdown.tsx` | Safe Markdown for AI answers (paragraphs, lists, bold, italic, code, links to app paths or http(s) only). Builds React elements, no HTML strings. |
| `apps/frontend/src/components/assistant/*` | The attendee assistant: launcher + sheet, and the answer cards (one component per card type). |

**Reusing it for the event-creation chat (#22):**

```tsx
const chat = useChat<EventChatResponse>({
  endpoint: "/api/admin/ai/event-chat",
  storageKey: "ba_event_chat",
  onResponse: (r) => setDraft(r.draft), // live draft preview next to the chat
});
<ChatPanel {...chat} onSend={chat.send} onRetry={chat.retry} suggestions={[…]} />
```

