import type { Room, Session } from "./schemas";
import { formatDate, formatRange, formatTime, isoToZoned, zonedToIso } from "./time";

/**
 * Schedule rules for the program editor. Pure, so the backend enforces them
 * and the session form shows the same messages before saving.
 */

export type ScheduleIssueCode = "room_conflict" | "over_capacity" | "below_booked" | "outside_event";

export type ScheduleIssue = {
  /** Form field the issue belongs to (zod-issue style, so `fieldErrors` can read it). */
  path: string[];
  code: ScheduleIssueCode;
  message: string;
  /** Sessions that already use the room at that time (room_conflict only). */
  conflicts?: Pick<Session, "id" | "title" | "start" | "end">[];
};

export type ScheduleDraft = Pick<Session, "start" | "end" | "roomId"> & {
  /** The session being edited, so it does not collide with itself. */
  id?: string;
  capacity?: number;
  plenary?: boolean;
  /** Seats already taken (going + checked in). The effective limit may not drop below it. */
  booked?: number;
};

export type ScheduleContext = {
  event: { start: string; end: string; timezone: string };
  rooms: Pick<Room, "id" | "name" | "capacity">[];
  sessions: Pick<Session, "id" | "title" | "start" | "end" | "roomId">[];
};

const ms = (iso: string) => Date.parse(iso);

/** Half-open intervals: a session ending at 10:30 does not collide with one starting at 10:30. */
export const timesOverlap = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

function eventSpan({ start, end, timezone: tz }: ScheduleContext["event"]) {
  const [d1, d2] = [formatDate(start, tz), formatDate(end, tz)];
  return d1 === d2 ? formatRange(start, end, tz) : `${d1} ${formatTime(start, tz)} – ${d2} ${formatTime(end, tz)}`;
}

export function checkSchedule(draft: ScheduleDraft, { event, rooms, sessions }: ScheduleContext): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const tz = event.timezone;
  if (!(ms(draft.end) > ms(draft.start))) return issues; // the input schema reports this one

  if (ms(draft.start) < ms(event.start) || ms(draft.end) > ms(event.end)) {
    issues.push({
      path: ["start"],
      code: "outside_event",
      message: `Sessions must fit within the event (${eventSpan(event)})`,
    });
  }

  const room = rooms.find((r) => r.id === draft.roomId);
  if (!room) return issues;

  const conflicts = sessions
    .filter((s) => s.id !== draft.id && s.roomId === room.id && timesOverlap(s, draft))
    .sort((a, b) => ms(a.start) - ms(b.start))
    .map(({ id, title, start, end }) => ({ id, title, start, end }));
  if (conflicts.length) {
    const list = conflicts.map((s) => `“${s.title}” ${formatRange(s.start, s.end, tz)}`).join(", ");
    issues.push({ path: ["roomId"], code: "room_conflict", message: `${room.name} is already booked: ${list}`, conflicts });
  }

  if (draft.capacity !== undefined && draft.capacity > room.capacity) {
    issues.push({
      path: ["capacity"],
      code: "over_capacity",
      message: `${room.name} has only ${room.capacity} seats. Lower the capacity or pick a bigger room.`,
    });
  }

  const limit = draft.capacity ?? room.capacity;
  if (!draft.plenary && draft.booked && draft.booked > limit && !issues.some((i) => i.code === "over_capacity")) {
    issues.push({
      path: ["capacity"],
      code: "below_booked",
      message: `${draft.booked} people already have a seat. Keep at least ${draft.booked} seats${draft.capacity === undefined ? " or pick a bigger room" : ""}.`,
    });
  }
  return issues;
}

/**
 * Same instant, written with the event zone's offset ("…T09:00:00+02:00").
 * Agenda code groups and compares session times as text, so every session of
 * an event has to use one format, whatever offset the client sent.
 */
export function toEventZoneIso(iso: string, timeZone: string) {
  const { date, time } = isoToZoned(iso, timeZone);
  return zonedToIso(date, time, timeZone);
}
