# AI assistant: answer cards

Status: **draft for review** (issue #23, branch `feat/23-ai-chat`). Field names may still change until the chat endpoints are approved.

The assistant answers with Markdown text plus up to **8 cards** about the things the answer mentions. Cards make the answer clickable and keep it honest: the model only chooses a card **type** and an **id**, and the backend checks that the id exists in the user's event and fills in the card's `data` from the event data. The model never writes card content, so a card cannot show something the event does not contain.

## Response shape

`POST /api/chat` returns:

```jsonc
{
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

The contract lives in `packages/shared/src/chat.ts` (`ChatCardSchema`, `ChatAnswerSchema`).

## Card types

### `session`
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

### `room`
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

### `speaker`
A speaker profile.

| Field | Type | Note |
|---|---|---|
| `name` | string | |
| `title`, `company`, `country` | string | |
| `photoUrl` | string \| absent | |
| `sessions` | `{ id, title, start }[]` | |
| `href` | string | `/e/<slug>/speakers` |

Typical questions: "Who is speaking about zero trust?", "Where does Anna talk?"

### `announcement`
A message from the organizers.

| Field | Type | Note |
|---|---|---|
| `message` | string | |
| `level` | `info` \| `warning` | warning = highlight it |
| `createdAt` | ISO string | |

Typical questions: "Any changes to the programme?", "What did the organizers announce?"

### `material`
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

### `info`
A practical info entry of the event (`EventConfig.info`, e.g. "Getting here", "Accessibility"). It has no id, so the card uses the entry's `title`: `{ "type": "info", "title": "Getting here", "data": … }`.

| Field | Type | Note |
|---|---|---|
| `title` | string | |
| `body` | string | |
| `href` | string | `/e/<slug>/info` |

Typical questions: "How do I get there from the airport?", "Is the venue step-free?", "What's the wifi?" (wifi is answered in the text, not as a card)

## Rules for the model

- Use cards only for items the answer is about, at most 8, most relevant first.
- Use ids exactly as returned by the tools. Never invent ids.
- No card when the question is not about event data or the answer is "I don't know".
- Summaries of slides are written in `text`; the `material` card only links the source. Summaries are never stored.

## Frontend notes

- Render each card type as its own small component; ignore unknown types so new types do not break older clients.
- Cards are compact and tappable on a phone; the whole card is the link (`href`).
- `session` and `room` cards can show a live badge from `status`.
