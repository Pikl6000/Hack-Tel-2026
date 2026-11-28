import { z } from "zod";
import { EventDraftFields, RoomInput, SessionInput, SpeakerInput, TrackInput } from "./schemas";
import { checkSchedule, type ScheduleContext } from "./schedule";

/**
 * Event builder chat (O-12, #22 / #94, docs/EVENT_CHAT.md).
 *
 * The AI fills a draft step by step through small tools. The draft lives in
 * the backend's temporary chat session and is saved only when the user
 * confirms (a new event gets `status: "draft"`). Items reference each other by
 * temporary keys; real ids are created on save.
 */

/** Temporary id of a draft item, chosen by the AI (e.g. "room-hall-a"). */
export const DraftKey = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[A-Za-z0-9_-]+$/, "Letters, digits, dashes and underscores only");

export const DraftRoomSchema = RoomInput.extend({ key: DraftKey });
export const DraftTrackSchema = TrackInput.extend({ key: DraftKey });
export const DraftSpeakerSchema = SpeakerInput.extend({ key: DraftKey });

const s = SessionInput.shape;
/** A session of the draft: like `SessionInput`, but rooms, tracks and speakers by draft key. */
export const DraftSessionSchema = z.object({
  key: DraftKey,
  title: s.title,
  description: s.description,
  type: s.type,
  start: s.start,
  end: s.end,
  roomKey: DraftKey,
  trackKey: DraftKey.optional(),
  speakerKeys: z.array(DraftKey).max(20).default([]),
  capacity: s.capacity,
  language: s.language,
  plenary: s.plenary,
});

export const EventDraftSchema = z.object({
  event: EventDraftFields.default({}),
  rooms: z.array(DraftRoomSchema).default([]),
  tracks: z.array(DraftTrackSchema).default([]),
  speakers: z.array(DraftSpeakerSchema).default([]),
  sessions: z.array(DraftSessionSchema).default([]),
});

export type DraftRoom = z.infer<typeof DraftRoomSchema>;
export type DraftTrack = z.infer<typeof DraftTrackSchema>;
export type DraftSpeaker = z.infer<typeof DraftSpeakerSchema>;
export type DraftSession = z.infer<typeof DraftSessionSchema>;
export type EventDraft = z.infer<typeof EventDraftSchema>;

export const emptyDraft = (): EventDraft => ({ event: {}, rooms: [], tracks: [], speakers: [], sessions: [] });

/**
 * Something the user still has to fix or decide.
 * - missing: required information not given yet (the AI asks for it)
 * - error: the draft cannot be saved like this (room conflict, unknown room, …)
 * - warning: can be saved, but worth a look (session without a speaker, …)
 */
export type DraftIssueSeverity = "missing" | "error" | "warning";
export type DraftIssue = {
  severity: DraftIssueSeverity;
  /** Where it belongs: "event.start", "rooms", "sessions.<key>.roomKey", … */
  path: string;
  message: string;
};

/** Session types that normally have no speaker. */
const NO_SPEAKER_TYPES = new Set(["break", "networking"]);

const ms = (iso: string) => Date.parse(iso);

function duplicateKeys(kind: string, items: { key: string }[], issues: DraftIssue[]) {
  const seen = new Set<string>();
  for (const { key } of items) {
    if (seen.has(key)) issues.push({ severity: "error", path: `${kind}.${key}`, message: `Key "${key}" is used twice in ${kind}` });
    seen.add(key);
  }
}

/**
 * Checks a draft. Pure (no Node or browser APIs), so the backend decides
 * `ready` with it and the frontend preview shows the same messages.
 */
export function checkDraft(draft: EventDraft): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const e = draft.event;

  const required: [keyof typeof e, string][] = [
    ["name", "Event name"],
    ["slug", "Event web address (slug)"],
    ["start", "Event start date and time"],
    ["end", "Event end date and time"],
    ["timezone", "Time zone"],
    ["venue", "Venue"],
  ];
  for (const [field, label] of required) {
    if (e[field] === undefined) issues.push({ severity: "missing", path: `event.${field}`, message: label });
  }
  const eventTimes = e.start && e.end && e.timezone ? { start: e.start, end: e.end, timezone: e.timezone } : null;
  if (e.start && e.end && !(ms(e.end) > ms(e.start))) {
    issues.push({ severity: "error", path: "event.end", message: "The event must end after it starts" });
  }

  if (!draft.rooms.length) issues.push({ severity: "missing", path: "rooms", message: "At least one room" });
  if (!draft.sessions.length) issues.push({ severity: "missing", path: "sessions", message: "At least one session in the programme" });

  duplicateKeys("rooms", draft.rooms, issues);
  duplicateKeys("tracks", draft.tracks, issues);
  duplicateKeys("speakers", draft.speakers, issues);
  duplicateKeys("sessions", draft.sessions, issues);

  const trackKeys = new Set(draft.tracks.map((t) => t.key));
  const speakerKeys = new Set(draft.speakers.map((sp) => sp.key));
  const rooms = draft.rooms.map((r) => ({ id: r.key, name: r.name, capacity: r.capacity }));

  // Without event times, only room conflicts and capacity are checked.
  const tz = e.timezone ?? "UTC";
  const ctx = (session: DraftSession): ScheduleContext => ({
    event: eventTimes ?? { start: session.start, end: session.end, timezone: tz },
    rooms,
    sessions: draft.sessions
      .filter((o) => o !== session)
      .map((o) => ({ id: o.key, title: o.title, start: o.start, end: o.end, roomId: o.roomKey })),
  });

  for (const session of draft.sessions) {
    const at = `sessions.${session.key}`;
    if (!(ms(session.end) > ms(session.start))) {
      issues.push({ severity: "error", path: `${at}.end`, message: `“${session.title}” must end after it starts` });
      continue;
    }
    if (!rooms.some((r) => r.id === session.roomKey)) {
      issues.push({ severity: "error", path: `${at}.roomKey`, message: `“${session.title}” uses an unknown room "${session.roomKey}"` });
    }
    if (session.trackKey && !trackKeys.has(session.trackKey)) {
      issues.push({ severity: "error", path: `${at}.trackKey`, message: `“${session.title}” uses an unknown track "${session.trackKey}"` });
    }
    for (const key of session.speakerKeys) {
      if (!speakerKeys.has(key)) issues.push({ severity: "error", path: `${at}.speakerKeys`, message: `“${session.title}” has an unknown speaker "${key}"` });
    }
    // Draft-internal ids are keys, so report conflicts only once per pair (the later key reports it).
    const scheduleIssues = checkSchedule(
      { id: session.key, start: session.start, end: session.end, roomId: session.roomKey, capacity: session.capacity, plenary: session.plenary },
      ctx(session),
    ).filter((i) => i.code !== "room_conflict" || i.conflicts?.some((c) => draft.sessions.findIndex((o) => o.key === c.id) < draft.sessions.indexOf(session)));
    for (const i of scheduleIssues) {
      issues.push({ severity: "error", path: `${at}.${i.path[0] === "roomId" ? "roomKey" : i.path[0]}`, message: `“${session.title}”: ${i.message}` });
    }
    if (!session.speakerKeys.length && !NO_SPEAKER_TYPES.has(session.type)) {
      issues.push({ severity: "warning", path: `${at}.speakerKeys`, message: `“${session.title}” has no speaker` });
    }
  }
  return issues;
}

/** The draft can be saved when nothing is missing and there are no errors. */
export const isDraftReady = (issues: DraftIssue[]) => !issues.some((i) => i.severity !== "warning");

/* ---------- API: POST /api/admin/ai/event-chat (+ /:sessionId/commit) ---------- */

export const EVENT_CHAT_MAX_MESSAGE = 2000;

export const EventChatInput = z.object({
  /** Omit for a new conversation; an unknown or expired id starts a new one. */
  sessionId: z.string().uuid().optional(),
  /** 2000 chars, so a whole agenda can be pasted. */
  message: z.string().trim().min(1).max(EVENT_CHAT_MAX_MESSAGE),
});
export type EventChatRequest = z.infer<typeof EventChatInput>;

export type EventChatResponse = {
  sessionId: string;
  /** The AI's answer, usually with the next 1–3 questions. */
  text: string;
  draft: EventDraft;
  issues: DraftIssue[];
  /** Same as `isDraftReady(issues)`: the confirm button is enabled. */
  ready: boolean;
};

export type EventChatCommitResponse = { slug: string };
