import { Hono, type Context } from "hono";
import {
  EventChatInput,
  EventInput,
  EventUpdateInput,
  SessionInput,
  SessionSchema,
  checkDraft,
  diffDraft,
  eventToDraft,
  isDraftReady,
  toEventZoneIso,
  type DraftIssue,
  type EventChatApplyResponse,
  type EventChatCommitResponse,
  type EventChatResponse,
  type EventConfig,
  type EventDraft,
  type EventEditChatResponse,
  type Session,
} from "@hacktel/shared";
import { adminsReady, data } from "../data";
import { aiEnabled } from "../ai/config";
import { EVENT_CHAT_TIMEOUT_MS, type EventChatSession, type EventEditContext, closeEventChat, findEventChat, openEventChat, runEventChat } from "../ai/event-chat";
import { createRateLimiter } from "../ai/rate-limit";
import { toHttpError } from "../ai/structured";
import { withCoordinates } from "../lib/geocode";
import { planSessionWrites } from "../lib/session-write-order";
import { HttpError, currentAdmin, currentAttendee, currentAttendeeForEvent, eventOr404, getNow, parseJson, requireAdmin } from "../lib/http";
import { publish } from "../lib/live";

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
  rateLimit(`admin:${me.id}`);
  const session = openEventChat(input.sessionId, `admin:${me.id}`);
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
  const session = findEventChat(c.req.param("sessionId"), `admin:${me.id}`);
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

/* ---------- Editing a saved event (docs/EVENT_CHAT.md) ---------- */

/**
 * Edit chat for a platform admin or an organizer of the event.
 *   POST /api/events/:slug/ai/event-chat                   { sessionId?, message } → EventEditChatResponse
 *   POST /api/events/:slug/ai/event-chat/:sessionId/apply  → { slug, applied }: saves the changes
 */
export const eventEditChat = new Hono();

/** Owner key of the conversation: the admin, or an organizer of this event. */
async function editor(c: Context, event: EventConfig) {
  await adminsReady;
  const admin = await currentAdmin(c);
  if (admin) return `admin:${admin.id}`;
  const base = await currentAttendee(c);
  if (!base) throw new HttpError(401, "Not signed in");
  const me = await currentAttendeeForEvent(c, event.id);
  if (!me || me.role !== "organizer") throw new HttpError(403, "Organizers only");
  return `attendee:${me.id}`;
}



async function editContext(event: EventConfig): Promise<EventEditContext & { saved: Session[] }> {
  const [rooms, tracks, speakers, sessions] = await Promise.all([
    data.listRooms(event.id),
    data.listTracks(event.id),
    data.listSpeakers(event.id),
    data.listSessions(event.id),
  ]);
  return {
    eventId: event.id,
    slug: event.slug,
    base: eventToDraft(event, rooms, tracks, speakers, sessions),
    // stats.going already counts both "going" and "checked_in" in MockStore and PostgresStore.
    booked: Object.fromEntries(sessions.map((s) => [s.id, s.stats.going])),
    registrations: Object.fromEntries(sessions.map((s) => [s.id, s.stats.going + s.stats.waitlist])),
    saved: sessions,
  };
}

function editIssues(session: EventChatSession): DraftIssue[] {
  const edit = session.edit!;
  const issues = checkDraft(session.draft, { booked: edit.booked });
  for (const key of edit.blocked) {
    const s = session.draft.sessions.find((x) => x.key === key);
    if (s) issues.push({ severity: "warning", path: `sessions.${key}`, message: `“${s.title}” has ${edit.registrations[key]} registrations and cannot be deleted` });
  }
  return issues;
}

eventEditChat.post("/:slug/ai/event-chat", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const owner = await editor(c, event);
  if (!aiEnabled()) throw new HttpError(503, "AI is not available right now");
  const input = await parseJson(c, EventChatInput);
  rateLimit(owner);
  const session = openEventChat(input.sessionId, owner, await editContext(event));
  let text: string;
  try {
    text = await runEventChat(session, input.message, getNow(c).now);
  } catch (err) {
    throw toHttpError(err, EVENT_CHAT_TIMEOUT_MS);
  }
  const issues = editIssues(session);
  return c.json({
    sessionId: session.id,
    text,
    draft: session.draft,
    issues,
    ready: isDraftReady(issues),
    changes: diffDraft(session.edit!.base, session.draft),
  } satisfies EventEditChatResponse);
});

/** Fields of a saved session the chat does not edit (links, booking); kept on update. */
const SESSION_FIELDS = Object.keys(SessionSchema.shape) as (keyof Session)[];
const persisted = (s: Session) => Object.fromEntries(SESSION_FIELDS.filter((k) => k !== "id" && k !== "eventId").map((k) => [k, s[k]])) as Omit<Session, "id" | "eventId">;

eventEditChat.post("/:slug/ai/event-chat/:sessionId/apply", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const owner = await editor(c, event);
  const session = findEventChat(c.req.param("sessionId"), owner, event.slug);
  if (!session) throw new HttpError(404, "Conversation not found or expired");
  const { base } = session.edit!;
  const draft = session.draft;
  const changes = diffDraft(base, draft);
  if (!changes.length) throw new HttpError(422, "There are no changes to apply");

  // Seats as they are now, not when the conversation started.
  const current = await editContext(event);
  const issues = checkDraft(draft, { booked: current.booked });
  if (!isDraftReady(issues)) throw new HttpError(422, "The draft has errors", { issues: issues.filter((i) => i.severity !== "warning") });
  const removedSessions = changes.filter((ch) => ch.section === "sessions" && ch.kind === "removed");
  const taken = removedSessions.find((ch) => (current.registrations[ch.key!] ?? 0) > 0);
  if (taken) throw new HttpError(409, `“${taken.label}” has registrations and cannot be deleted`);

  // Validate everything before the first write.
  const eventChanged = changes.some((ch) => ch.section === "event");
  const { slug: _slug, ...eventFields } = draft.event;
  const update = eventChanged ? EventUpdateInput.safeParse(eventFields) : null;
  if (update && !update.success) throw new HttpError(422, update.error.issues[0]?.message ?? "Invalid event fields");
  const tz = (update?.success ? update.data.timezone : undefined) ?? event.timezone;
  const touched = new Set(changes.filter((ch) => ch.section === "sessions" && ch.kind !== "removed").map((ch) => ch.key!));
  const sessions = draft.sessions
    .filter((s) => touched.has(s.key))
    .map((s) => {
      const r = SessionInput.safeParse({ ...s, roomId: s.roomKey, trackId: s.trackKey, speakerIds: s.speakerKeys });
      if (!r.success) throw new HttpError(422, `“${s.title}”: ${r.error.issues[0]?.message}`);
      return { key: s.key, ...r.data };
    });

  // Plan a single-pass write order when acyclic; cyclic swaps (plan === null)
  // are resolved below by temporarily parking one saved session.
  const removedIds = new Set(removedSessions.map((ch) => ch.key!));
  const plan = planSessionWrites(
    current.saved.map((s) => ({ id: s.id, roomId: s.roomId, start: s.start, end: s.end })),
    removedIds,
    sessions.map((s) => ({ id: s.key, roomId: s.roomId, start: s.start, end: s.end })),
  );
  const byKey = new Map(sessions.map((s) => [s.key, s]));

  if (update?.success) {
    const { wifi, info, ...fields } = update.data;
    await data.updateEvent(event.id, {
      ...fields,
      venue: await withCoordinates(fields.venue, event.venue),
      ...(wifi !== undefined ? { wifi: wifi ?? undefined } : {}),
      ...(info !== undefined ? { info } : {}),
    });
  }

  const kinds = (section: string) => new Map(changes.filter((ch) => ch.section === section).map((ch) => [ch.key!, ch.kind]));
  // Saved items keep their id as key; new ones get a real id here.
  const ids = new Map<string, string>();
  const idOf = (key: string) => ids.get(key) ?? key;

  const roomKinds = kinds("rooms");
  const savedRooms = new Map((await data.listRooms(event.id)).map((r) => [r.id, r]));
  for (const { key, ...room } of draft.rooms) {
    if (roomKinds.get(key) === "new") ids.set(key, (await data.createRoom({ ...room, eventId: event.id })).id);
    // The chat does not edit the "how to find it" text; keep it.
    else if (roomKinds.get(key) === "changed") await data.updateRoom(key, { description: savedRooms.get(key)?.description, ...room });
  }
  const trackKinds = kinds("tracks");
  for (const { key, ...track } of draft.tracks) {
    if (trackKinds.get(key) === "new") ids.set(key, (await data.createTrack({ ...track, eventId: event.id })).id);
    else if (trackKinds.get(key) === "changed") await data.updateTrack(key, track);
  }
  const speakerKinds = kinds("speakers");
  for (const { key, ...speaker } of draft.speakers) {
    if (speakerKinds.get(key) === "new") ids.set(key, (await data.createSpeaker({ ...speaker, eventId: event.id })).id);
    else if (speakerKinds.get(key) === "changed") await data.updateSpeaker(key, speaker);
  }
  const savedById = new Map(current.saved.map((s) => [s.id, s]));
  // Removed sessions first, so their slots are free; then write in planned order
  // (or retry with temporary parking when the draft swaps sessions cyclically).
  for (const id of removedIds) await data.deleteSession(id);
  const writeSession = async ({ key, ...s }: (typeof sessions)[number]) => {
    const fields = {
      ...s,
      start: toEventZoneIso(s.start, tz),
      end: toEventZoneIso(s.end, tz),
      roomId: idOf(s.roomId),
      trackId: s.trackId ? idOf(s.trackId) : undefined,
      capacity: s.capacity,
      speakerIds: [...new Set(s.speakerIds.map(idOf))],
    };
    const saved = savedById.get(key);
    if (saved) await data.updateSession(key, { ...persisted(saved), ...fields });
    else await data.createSession({ ...fields, eventId: event.id });
  };
  if (plan) {
    for (const { id } of plan) await writeSession(byKey.get(id)!);
  } else {
    const latestEnd = Math.max(
      Date.parse(event.end),
      ...current.saved.map((s) => Date.parse(s.end)),
      ...sessions.map((s) => Date.parse(toEventZoneIso(s.end, tz))),
    );
    let parkCursor = latestEnd + 24 * 60 * 60_000;
    const parked = new Set<string>();
    let pending = sessions;
    while (pending.length) {
      const blocked: typeof sessions = [];
      let lastConflict: unknown;
      for (const item of pending) {
        try {
          await writeSession(item);
        } catch (err) {
          if (!(err instanceof HttpError && err.status === 409)) throw err;
          blocked.push(item);
          lastConflict = err;
        }
      }
      if (blocked.length === pending.length) {
        const candidate = blocked.find((s) => savedById.has(s.key) && !parked.has(s.key));
        if (!candidate) throw lastConflict;
        parked.add(candidate.key);
        const saved = savedById.get(candidate.key)!;
        const parkStart = new Date(parkCursor).toISOString();
        const parkEnd = new Date(parkCursor + 60_000).toISOString();
        parkCursor += 60 * 60_000;
        await data.updateSession(candidate.key, { ...persisted(saved), start: parkStart, end: parkEnd });
      }
      pending = blocked;
    }
  }
  for (const ch of changes.filter((x) => x.kind === "removed")) {
    if (ch.section === "speakers") await data.deleteSpeaker(ch.key!);
    if (ch.section === "tracks") await data.deleteTrack(ch.key!);
    if (ch.section === "rooms") await data.deleteRoom(ch.key!);
  }

  if (eventChanged) publish(event.id, "event");
  publish(event.id, "sessions");
  closeEventChat(session.id);
  return c.json({ slug: event.slug, applied: changes.length } satisfies EventChatApplyResponse);
});
