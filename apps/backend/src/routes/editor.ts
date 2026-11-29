import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  RoomInput,
  SessionInput,
  SpeakerInput,
  TrackInput,
  checkSchedule,
  toEventZoneIso,
  type EventConfig,
  type ScheduleIssue,
  type Session,
} from "@hacktel/shared";
import { adminsReady, data } from "../data";
import { HttpError, eventOr404, parseJson, requireEventEditor } from "../lib/http";
import { publish } from "../lib/live";

/**
 * Program editor: rooms, tracks, speakers and sessions of one event.
 * Mounted next to the public event routes (/api/events/:slug/...); reads stay
 * public there, writes need the event's organizer or a platform admin.
 */
export const editor = new Hono();

type Issue = { path: string[]; message: string };

/** Event from the URL + permission check. */
async function editableEvent(c: Context) {
  await adminsReady;
  const event = await eventOr404(c.req.param("slug")!);
  await requireEventEditor(c, event);
  return event;
}

/** 409 with zod-issue-like details, so the forms can highlight the field. */
const conflict = (issues: Issue[]) => new HttpError(409, issues[0].message, issues);

const sessionsUsing = (sessions: Session[], pred: (s: Session) => boolean) => {
  const used = sessions.filter(pred);
  const names = used
    .slice(0, 3)
    .map((s) => `“${s.title}”`)
    .join(", ");
  return { count: used.length, names: used.length > 3 ? `${names} and ${used.length - 3} more` : names };
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/* ---------- Rooms ---------- */

async function checkRoom(event: EventConfig, input: z.infer<typeof RoomInput>, roomId?: string) {
  const [rooms, sessions] = await Promise.all([data.listRooms(event.id), data.listSessions(event.id)]);
  const issues: Issue[] = [];
  if (rooms.some((r) => r.id !== roomId && sameName(r.name, input.name)))
    issues.push({ path: ["name"], message: `There is already a room called ${input.name}` });
  if (roomId) {
    const here = sessions.filter((s) => s.roomId === roomId);
    const tooBig = here.filter((s) => s.capacity !== undefined && s.capacity > input.capacity);
    // Sessions without their own limit use the room's: it must still fit everyone already booked.
    const overbooked = here.filter((s) => s.capacity === undefined && !s.plenary && s.stats.going > input.capacity);
    const need = [...tooBig.map((s) => s.capacity!), ...overbooked.map((s) => s.stats.going)];
    if (need.length)
      issues.push({
        path: ["capacity"],
        message: `Keep at least ${Math.max(...need)} seats: ${[
          ...tooBig.map((s) => `“${s.title}” has ${s.capacity}`),
          ...overbooked.map((s) => `“${s.title}” has ${s.stats.going} booked`),
        ].join(", ")}.`,
      });
  }
  if (issues.length) throw conflict(issues);
}

editor.post("/:slug/rooms", async (c) => {
  const event = await editableEvent(c);
  const input = await parseJson(c, RoomInput);
  await checkRoom(event, input);
  const room = await data.createRoom({ ...input, eventId: event.id });
  publish(event.id, "sessions");
  return c.json({ room }, 201);
});

editor.put("/:slug/rooms/:id", async (c) => {
  const event = await editableEvent(c);
  const roomId = c.req.param("id");
  const existing = (await data.listRooms(event.id)).find((r) => r.id === roomId);
  if (!existing) throw new HttpError(404, "Room not found");
  const input = await parseJson(c, RoomInput);
  await checkRoom(event, input, roomId);
  // RoomInput does not expose description; keep the existing "how to find it" text.
  const room = await data.updateRoom(roomId, { description: existing.description, ...input });
  publish(event.id, "sessions");
  return c.json({ room });
});

editor.delete("/:slug/rooms/:id", async (c) => {
  const event = await editableEvent(c);
  const roomId = c.req.param("id");
  const room = (await data.listRooms(event.id)).find((r) => r.id === roomId);
  if (!room) throw new HttpError(404, "Room not found");
  const used = sessionsUsing(await data.listSessions(event.id), (s) => s.roomId === roomId);
  if (used.count) throw new HttpError(409, `${room.name} is used by ${used.names}. Move or delete those sessions first.`);
  await data.deleteRoom(roomId);
  publish(event.id, "sessions");
  return c.json({ ok: true });
});

/* ---------- Tracks ---------- */

async function checkTrack(event: EventConfig, input: z.infer<typeof TrackInput>, trackId?: string) {
  const tracks = await data.listTracks(event.id);
  if (tracks.some((t) => t.id !== trackId && sameName(t.name, input.name)))
    throw conflict([{ path: ["name"], message: `There is already a track called ${input.name}` }]);
}

editor.post("/:slug/tracks", async (c) => {
  const event = await editableEvent(c);
  const input = await parseJson(c, TrackInput);
  await checkTrack(event, input);
  const track = await data.createTrack({ ...input, eventId: event.id });
  publish(event.id, "sessions");
  return c.json({ track }, 201);
});

editor.put("/:slug/tracks/:id", async (c) => {
  const event = await editableEvent(c);
  const trackId = c.req.param("id");
  if (!(await data.listTracks(event.id)).some((t) => t.id === trackId)) throw new HttpError(404, "Track not found");
  const input = await parseJson(c, TrackInput);
  await checkTrack(event, input, trackId);
  const track = await data.updateTrack(trackId, input);
  publish(event.id, "sessions");
  return c.json({ track });
});

editor.delete("/:slug/tracks/:id", async (c) => {
  const event = await editableEvent(c);
  const trackId = c.req.param("id");
  const track = (await data.listTracks(event.id)).find((t) => t.id === trackId);
  if (!track) throw new HttpError(404, "Track not found");
  const used = sessionsUsing(await data.listSessions(event.id), (s) => s.trackId === trackId);
  if (used.count) throw new HttpError(409, `${track.name} is used by ${used.names}. Change their track first.`);
  await data.deleteTrack(trackId);
  publish(event.id, "sessions");
  return c.json({ ok: true });
});

/* ---------- Speakers ---------- */

editor.post("/:slug/speakers", async (c) => {
  const event = await editableEvent(c);
  const input = await parseJson(c, SpeakerInput);
  const speaker = await data.createSpeaker({ ...input, eventId: event.id });
  publish(event.id, "sessions");
  return c.json({ speaker }, 201);
});

editor.put("/:slug/speakers/:id", async (c) => {
  const event = await editableEvent(c);
  const speakerId = c.req.param("id");
  if (!(await data.listSpeakers(event.id)).some((s) => s.id === speakerId)) throw new HttpError(404, "Speaker not found");
  const input = await parseJson(c, SpeakerInput);
  const speaker = await data.updateSpeaker(speakerId, input);
  publish(event.id, "sessions");
  return c.json({ speaker });
});

editor.delete("/:slug/speakers/:id", async (c) => {
  const event = await editableEvent(c);
  const speakerId = c.req.param("id");
  const speaker = (await data.listSpeakers(event.id)).find((s) => s.id === speakerId);
  if (!speaker) throw new HttpError(404, "Speaker not found");
  const used = sessionsUsing(await data.listSessions(event.id), (s) => s.speakerIds.includes(speakerId));
  if (used.count) throw new HttpError(409, `${speaker.name} speaks in ${used.names}. Remove them from those sessions first.`);
  await data.deleteSpeaker(speakerId);
  publish(event.id, "sessions");
  return c.json({ ok: true });
});

/* ---------- Sessions ---------- */

/** References must belong to this event (422); schedule rules give 409 "conflict". */
async function checkSession(event: EventConfig, input: z.infer<typeof SessionInput>, existing?: { id: string; booked: number }) {
  const [rooms, tracks, speakers, sessions] = await Promise.all([
    data.listRooms(event.id),
    data.listTracks(event.id),
    data.listSpeakers(event.id),
    data.listSessions(event.id),
  ]);
  const invalid: Issue[] = [];
  if (!rooms.some((r) => r.id === input.roomId)) invalid.push({ path: ["roomId"], message: "Pick a room of this event" });
  if (input.trackId && !tracks.some((t) => t.id === input.trackId))
    invalid.push({ path: ["trackId"], message: "Pick a track of this event" });
  if (input.speakerIds.some((id) => !speakers.some((s) => s.id === id)))
    invalid.push({ path: ["speakerIds"], message: "Pick speakers of this event" });
  if (invalid.length) throw new HttpError(422, "Validation failed", invalid);

  const issues: ScheduleIssue[] = checkSchedule(
    { ...input, id: existing?.id, booked: existing?.booked ?? 0 },
    { event, rooms, sessions },
  );
  if (issues.length) throw conflict(issues);
}

const normalizeSession = (event: EventConfig, input: z.infer<typeof SessionInput>) => ({
  ...input,
  start: toEventZoneIso(input.start, event.timezone),
  end: toEventZoneIso(input.end, event.timezone),
  speakerIds: [...new Set(input.speakerIds)],
});

editor.post("/:slug/sessions", async (c) => {
  const event = await editableEvent(c);
  const input = normalizeSession(event, await parseJson(c, SessionInput));
  await checkSession(event, input);
  const session = await data.createSession({ ...input, eventId: event.id });
  publish(event.id, "sessions");
  return c.json({ session }, 201);
});

editor.put("/:slug/sessions/:id", async (c) => {
  const event = await editableEvent(c);
  const existing = await data.getSession(c.req.param("id"));
  if (!existing || existing.eventId !== event.id) throw new HttpError(404, "Session not found");
  const input = normalizeSession(event, await parseJson(c, SessionInput));
  await checkSession(event, input, { id: existing.id, booked: existing.stats.going });
  const session = await data.updateSession(existing.id, input);
  publish(event.id, "sessions");
  return c.json({ session });
});

editor.delete("/:slug/sessions/:id", async (c) => {
  const event = await editableEvent(c);
  const existing = await data.getSession(c.req.param("id"));
  if (!existing || existing.eventId !== event.id) throw new HttpError(404, "Session not found");
  await data.deleteSession(existing.id);
  publish(event.id, "sessions");
  return c.json({ ok: true });
});
