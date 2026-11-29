import { toEventZoneIso, type EventConfig } from "@hacktel/shared";
import type { DataAdapter } from "../data/adapter";

export type DuplicateEventInput = { slug: string; name: string; start?: string };

/**
 * Duplicate an event's structure into a new draft (O-10, docs/DATABASE.md):
 * settings, tracks, rooms, speakers and sessions with new ids, all dates moved by
 * `start - source.start`. Nothing that belongs to the past edition is copied:
 * attendees, registrations, check-ins, photos, materials, announcements, questions,
 * feedback, nor per-edition links (slides, recordings, Teams, photo import folder).
 */
export async function duplicateEvent(data: DataAdapter, source: EventConfig, input: DuplicateEventInput): Promise<EventConfig> {
  const offsetMs = input.start ? Date.parse(input.start) - Date.parse(source.start) : 0;
  const shift = (iso: string) => toEventZoneIso(new Date(Date.parse(iso) + offsetMs).toISOString(), source.timezone);

  const [tracks, rooms, speakers, sessions] = await Promise.all([
    data.listTracks(source.id),
    data.listRooms(source.id),
    data.listSpeakers(source.id),
    data.listSessions(source.id),
  ]);

  const {
    id: _id,
    slug: _slug,
    name: _name,
    start,
    end,
    status: _status,
    sourceEventId: _sourceEventId,
    isTemplate: _isTemplate,
    photoSourceUrl: _photoSourceUrl,
    ...settings
  } = source;
  const event = await data.createEvent({
    ...settings,
    slug: input.slug,
    name: input.name,
    start: shift(start),
    end: shift(end),
    status: "draft",
    sourceEventId: source.id,
  });

  const trackIds = new Map<string, string>();
  for (const { id, eventId: _e, ...fields } of tracks) {
    trackIds.set(id, (await data.createTrack({ ...fields, eventId: event.id })).id);
  }
  const roomIds = new Map<string, string>();
  for (const { id, eventId: _e, ...fields } of rooms) {
    roomIds.set(id, (await data.createRoom({ ...fields, eventId: event.id })).id);
  }
  const speakerIds = new Map<string, string>();
  for (const { id, eventId: _e, ...fields } of speakers) {
    speakerIds.set(id, (await data.createSpeaker({ ...fields, eventId: event.id })).id);
  }

  for (const s of sessions) {
    const {
      id: _id2,
      eventId: _e,
      stats: _stats,
      slidesUrl: _slides,
      recordingUrl: _recording,
      teamsJoinUrl: _teams,
      ...fields
    } = s;
    const roomId = roomIds.get(s.roomId);
    if (!roomId) continue; // a session must have a room; a dangling one is not worth copying
    const trackId = s.trackId ? trackIds.get(s.trackId) : undefined;
    await data.createSession({
      ...fields,
      eventId: event.id,
      start: shift(s.start),
      end: shift(s.end),
      roomId,
      trackId,
      speakerIds: s.speakerIds.map((sid) => speakerIds.get(sid)).filter((sid): sid is string => Boolean(sid)),
    });
  }

  return event;
}
