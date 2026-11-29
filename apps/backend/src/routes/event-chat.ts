import { Hono } from "hono";
import {
  EventChatInput,
  EventInput,
  SessionInput,
  checkDraft,
  isDraftReady,
  toEventZoneIso,
  type EventChatCommitResponse,
  type EventChatResponse,
  type EventDraft,
} from "@hacktel/shared";
import { data } from "../data";
import { aiEnabled } from "../ai/config";
import { EVENT_CHAT_TIMEOUT_MS, closeEventChat, findEventChat, openEventChat, runEventChat } from "../ai/event-chat";
import { createRateLimiter } from "../ai/rate-limit";
import { toHttpError } from "../ai/structured";
import { withCoordinates } from "../lib/geocode";
import { HttpError, getNow, parseJson, requireAdmin } from "../lib/http";

/**
 * Event builder chat for platform admins (O-12, #95, docs/EVENT_CHAT.md).
 *   POST /api/admin/ai/event-chat                    { sessionId?, message } → { sessionId, text, draft, issues, ready }
 *   POST /api/admin/ai/event-chat/:sessionId/commit  → 201 { slug }: saves the draft as a new event with status "draft"
 * Nothing is stored before the commit.
 */
export const eventChat = new Hono();

/** 10 messages per admin per minute (each one can be a long tool loop). */
const rateLimit = createRateLimiter(10, 60_000, "Too many messages, please wait a moment");

const respond = (sessionId: string, text: string, draft: EventDraft): EventChatResponse => {
  const issues = checkDraft(draft);
  return { sessionId, text, draft, issues, ready: isDraftReady(issues) };
};

eventChat.post("/", async (c) => {
  const me = await requireAdmin(c);
  if (!aiEnabled()) throw new HttpError(503, "AI is not available right now");
  const input = await parseJson(c, EventChatInput);
  rateLimit(me.id);
  const session = openEventChat(input.sessionId, me.id);
  let text: string;
  try {
    text = await runEventChat(session, input.message, getNow(c).now);
  } catch (err) {
    throw toHttpError(err, EVENT_CHAT_TIMEOUT_MS);
  }
  return c.json(respond(session.id, text, session.draft));
});

/** Defaults the chat does not ask for. */
const DEFAULT_BRAND_COLOR = "#e20074";

eventChat.post("/:sessionId/commit", async (c) => {
  const me = await requireAdmin(c);
  const session = findEventChat(c.req.param("sessionId"), me.id);
  if (!session) throw new HttpError(404, "Conversation not found or expired");
  const draft = session.draft;
  const issues = checkDraft(draft);
  if (!isDraftReady(issues)) {
    throw new HttpError(422, "The draft is not complete yet", { issues: issues.filter((i) => i.severity !== "warning") });
  }

  const parsed = EventInput.safeParse({ brandColor: DEFAULT_BRAND_COLOR, languages: ["EN"], ...draft.event });
  if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Invalid event fields");
  const input = parsed.data;
  if (await data.getEvent(input.slug)) throw new HttpError(409, "This address is already taken", { field: "slug" });

  // Validate every session before writing anything, so a commit never stops half way.
  const tz = input.timezone;
  const sessions = draft.sessions.map((s) => {
    const r = SessionInput.safeParse({ ...s, roomId: s.roomKey, trackId: s.trackKey, speakerIds: s.speakerKeys });
    if (!r.success) throw new HttpError(422, `“${s.title}”: ${r.error.issues[0]?.message}`);
    return { key: s.key, ...r.data };
  });

  const { wifi, info, ...fields } = input;
  const event = await data.createEvent({
    ...fields,
    venue: await withCoordinates(input.venue),
    info: info ?? [],
    ...(wifi ? { wifi } : {}),
    status: "draft",
  });
  const roomIds = new Map<string, string>();
  for (const { key, ...room } of draft.rooms) roomIds.set(key, (await data.createRoom({ ...room, eventId: event.id })).id);
  const trackIds = new Map<string, string>();
  for (const { key, ...track } of draft.tracks) trackIds.set(key, (await data.createTrack({ ...track, eventId: event.id })).id);
  const speakerIds = new Map<string, string>();
  for (const { key, ...speaker } of draft.speakers) speakerIds.set(key, (await data.createSpeaker({ ...speaker, eventId: event.id })).id);
  for (const { key: _key, ...s } of sessions) {
    await data.createSession({
      ...s,
      eventId: event.id,
      start: toEventZoneIso(s.start, tz),
      end: toEventZoneIso(s.end, tz),
      roomId: roomIds.get(s.roomId)!,
      trackId: s.trackId ? trackIds.get(s.trackId) : undefined,
      speakerIds: [...new Set(s.speakerIds.map((k) => speakerIds.get(k)!))],
    });
  }
  closeEventChat(session.id);
  return c.json({ slug: event.slug } satisfies EventChatCommitResponse, 201);
});
