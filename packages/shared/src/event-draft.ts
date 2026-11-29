import { z } from "zod";
import { EventDraftFields, RoomInput, SessionInput, SpeakerInput, TrackInput } from "./schemas";
import type { EventConfig, Room, Session, Speaker, Track } from "./schemas";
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
 * `booked`: seats already taken per session key (editing a saved event), so
 * the capacity cannot drop below them.
 */
export function checkDraft(draft: EventDraft, opts: { booked?: Record<string, number> } = {}): DraftIssue[] {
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
      { id: session.key, start: session.start, end: session.end, roomId: session.roomKey, capacity: session.capacity, plenary: session.plenary, booked: opts.booked?.[session.key] },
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

/* ---------- Editing an existing event through the chat (docs/EVENT_CHAT.md) ---------- */

/**
 * An existing event as a draft, so the chat can edit it. Keys are the real
 * ids, so items that keep their key are updates, not new items.
 */
export function eventToDraft(
  event: EventConfig,
  rooms: Room[],
  tracks: Track[],
  speakers: Speaker[],
  sessions: Session[],
): EventDraft {
  const v = event.venue;
  return {
    event: {
      slug: event.slug,
      name: event.name,
      tagline: event.tagline,
      description: event.description,
      start: event.start,
      end: event.end,
      timezone: event.timezone,
      venue: {
        name: v.name,
        address: v.address,
        ...(v.lat !== undefined && v.lng !== undefined ? { lat: v.lat, lng: v.lng } : {}),
        placeQuery: v.placeQuery,
        mapUrl: v.mapUrl,
        floorPlanUrl: v.floorPlanUrl,
      },
      brandColor: event.brandColor,
      logoUrl: event.logoUrl,
      languages: event.languages,
      wifi: event.wifi ? { ssid: event.wifi.ssid, password: event.wifi.password } : undefined,
      info: event.info.map(({ title, body }) => ({ title, body })),
      ...(event.photoRetentionDays !== undefined ? { photoRetentionDays: event.photoRetentionDays } : {}),
    },
    rooms: rooms.map((r) => ({ key: r.id, name: r.name, capacity: r.capacity, floor: r.floor })),
    tracks: tracks.map((t) => ({ key: t.id, name: t.name, color: t.color })),
    speakers: speakers.map((s) => ({ key: s.id, name: s.name, title: s.title, company: s.company, country: s.country, bio: s.bio, photoUrl: s.photoUrl })),
    sessions: sessions.map((s) => ({
      key: s.id,
      title: s.title,
      description: s.description,
      type: s.type,
      start: s.start,
      end: s.end,
      roomKey: s.roomId,
      trackKey: s.trackId,
      speakerKeys: [...s.speakerIds],
      capacity: s.capacity,
      language: s.language,
      plenary: s.plenary,
    })),
  };
}

export type DraftChangeKind = "new" | "changed" | "removed";
export type DraftSection = "event" | "rooms" | "tracks" | "speakers" | "sessions";
/** One difference between the saved event and the draft, for the preview badges and "Apply changes". */
export type DraftChange = {
  kind: DraftChangeKind;
  section: DraftSection;
  /** Item key (= id for saved items); missing for the event itself. */
  key?: string;
  /** Room / track / speaker name, session title, or the changed event fields. */
  label: string;
};

/** Stable JSON: sorted keys, undefined fields dropped (so `{ a: undefined }` equals `{}`). */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** What changed from `base` (the saved event) to `draft`. Pure. */
export function diffDraft(base: EventDraft, draft: EventDraft): DraftChange[] {
  const changes: DraftChange[] = [];
  const fields = [...new Set([...Object.keys(base.event), ...Object.keys(draft.event)])] as (keyof EventDraft["event"])[];
  const changedFields = fields.filter((f) => !same(base.event[f], draft.event[f]));
  if (changedFields.length) changes.push({ kind: "changed", section: "event", label: changedFields.join(", ") });

  const section = <T extends { key: string }>(name: Exclude<DraftSection, "event">, before: T[], after: T[], label: (x: T) => string) => {
    const old = new Map(before.map((x) => [x.key, x]));
    const now = new Set(after.map((x) => x.key));
    for (const item of after) {
      const prev = old.get(item.key);
      if (!prev) changes.push({ kind: "new", section: name, key: item.key, label: label(item) });
      else if (!same(prev, item)) changes.push({ kind: "changed", section: name, key: item.key, label: label(item) });
    }
    for (const item of before) if (!now.has(item.key)) changes.push({ kind: "removed", section: name, key: item.key, label: label(item) });
  };
  section("rooms", base.rooms, draft.rooms, (r) => r.name);
  section("tracks", base.tracks, draft.tracks, (t) => t.name);
  section("speakers", base.speakers, draft.speakers, (s) => s.name);
  section("sessions", base.sessions, draft.sessions, (s) => s.title);
  return changes;
}

/** Response of the edit chat: like `EventChatResponse`, plus the changes against the saved event. */
export type EventEditChatResponse = EventChatResponse & { changes: DraftChange[] };
export type EventChatApplyResponse = { slug: string; applied: number };
