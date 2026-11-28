import { z } from "zod";

/**
 * Domain model. These shapes map 1:1 to SharePoint lists later
 * (see apps/backend/src/data/graph-store.ts).
 */

export const EventConfigSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  start: z.string(), // ISO with offset
  end: z.string(),
  timezone: z.string(), // IANA, e.g. Europe/Bratislava
  venue: z.object({
    name: z.string(),
    address: z.string(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    placeQuery: z.string().optional(),
    mapUrl: z.string().optional(),
    floorPlanUrl: z.string().optional(),
  }),
  wifi: z.object({ ssid: z.string(), password: z.string() }).optional(),
  info: z.array(z.object({ title: z.string(), body: z.string() })),
  brandColor: z.string(),
  languages: z.array(z.string()),
  /** Optional event logo (absolute URL or /path). Falls back to initials. */
  logoUrl: z.string().optional(),
});
export type EventConfig = z.infer<typeof EventConfigSchema>;

export const RoomSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string(),
  capacity: z.number().int().positive(),
  floor: z.string().optional(),
});
export type Room = z.infer<typeof RoomSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string(),
  color: z.string(),
});
export type Track = z.infer<typeof TrackSchema>;

export const SpeakerSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string(),
  title: z.string(),
  company: z.string(),
  country: z.string(),
  bio: z.string(),
  photoUrl: z.string().optional(),
});
export type Speaker = z.infer<typeof SpeakerSchema>;

export const SessionTypeSchema = z.enum([
  "keynote",
  "talk",
  "workshop",
  "panel",
  "break",
  "networking",
]);
export type SessionType = z.infer<typeof SessionTypeSchema>;

export const SessionSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  title: z.string(),
  description: z.string(),
  type: SessionTypeSchema,
  start: z.string(),
  end: z.string(),
  roomId: z.string(),
  trackId: z.string().optional(),
  speakerIds: z.array(z.string()),
  /** Overrides room capacity (e.g. workshops with limited seats). */
  capacity: z.number().int().positive().optional(),
  language: z.string().default("EN"),
  /** Plenary sessions are for everyone: no registration needed. */
  plenary: z.boolean().default(false),
  teamsJoinUrl: z.string().optional(),
  slidesUrl: z.string().optional(),
  recordingUrl: z.string().optional(),
});
export type Session = z.infer<typeof SessionSchema>;

export const AttendeeRoleSchema = z.enum(["attendee", "speaker", "organizer"]);

export const AttendeeSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  email: z.string().email(),
  name: z.string(),
  company: z.string().optional(),
  country: z.string(),
  /** External guest = no account in the Microsoft 365 tenant. */
  isExternal: z.boolean(),
  role: AttendeeRoleSchema,
  timezone: z.string().optional(),
  /** Secret used for QR ticket and calendar feed; never a login credential. */
  token: z.string(),
});
export type Attendee = z.infer<typeof AttendeeSchema>;

export const RegistrationStatusSchema = z.enum(["going", "waitlist", "checked_in"]);
export type RegistrationStatus = z.infer<typeof RegistrationStatusSchema>;

export const RegistrationSchema = z.object({
  id: z.string(),
  attendeeId: z.string(),
  sessionId: z.string(),
  status: RegistrationStatusSchema,
  createdAt: z.string(),
});
export type Registration = z.infer<typeof RegistrationSchema>;

export const AnnouncementSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  message: z.string(),
  level: z.enum(["info", "warning"]),
  createdAt: z.string(),
  author: z.string(),
  /** Draft announcements are invisible to attendees until published or scheduled time arrives. */
  status: z.enum(["published", "draft", "scheduled"]).default("published"),
  /** For scheduled announcements: when it becomes visible (ISO string). */
  publishAt: z.string().optional(),
  /** Pinned announcements always show on top of the feed. */
  pinned: z.boolean().default(false),
});
export type Announcement = z.infer<typeof AnnouncementSchema>;

export const PhotoSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  sessionId: z.string().optional(),
  uploaderId: z.string(),
  uploaderName: z.string(),
  caption: z.string().optional(),
  contentType: z.string(),
  createdAt: z.string(),
});
export type Photo = z.infer<typeof PhotoSchema>;

export const FeedbackSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  attendeeId: z.string(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
  createdAt: z.string(),
});
export type Feedback = z.infer<typeof FeedbackSchema>;

export const QuestionSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  text: z.string(),
  author: z.string(),
  votes: z.number().int().nonnegative(),
  answered: z.boolean(),
  createdAt: z.string(),
});
export type Question = z.infer<typeof QuestionSchema>;

/* ---------- API input schemas ---------- */

export const LoginInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(100).optional(),
  country: z.string().trim().min(2).max(60).optional(),
  /** Event to sign in to. Defaults to the first event. */
  eventSlug: z.string().min(1).optional(),
});

export const RegisterInput = z.object({ sessionId: z.string().min(1) });

export const AnnouncementInput = z
  .object({
    message: z.string().trim().min(1).max(500),
    level: z.enum(["info", "warning"]).default("info"),
    /** Omit = publish now. "draft" saves it unpublished, "scheduled" waits for publishAt. */
    status: z.enum(["published", "draft", "scheduled"]).default("published"),
    /** Required when status is "scheduled": when the announcement becomes visible (ISO string). */
    publishAt: z.string().optional(),
    /** Pinned announcements always show on top of the feed. */
    pinned: z.boolean().default(false),
  })
  .refine((v) => v.status !== "scheduled" || Boolean(v.publishAt), {
    message: "Scheduled announcements need publishAt",
    path: ["publishAt"],
  });

export const AnnouncementUpdateInput = z
  .object({
    message: z.string().trim().min(1).max(500).optional(),
    level: z.enum(["info", "warning"]).optional(),
    status: z.enum(["published", "draft", "scheduled"]).optional(),
    publishAt: z.string().optional(),
    pinned: z.boolean().optional(),
  })
  .refine((v) => v.status !== "scheduled" || Boolean(v.publishAt), {
    message: "Scheduled announcements need publishAt",
    path: ["publishAt"],
  });

export const FeedbackInput = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

export const QUESTION_MAX_LENGTH = 500;

export const QuestionInput = z.object({
  text: z.string().trim().min(1).max(QUESTION_MAX_LENGTH),
});

export const QuestionAnsweredInput = z.object({ answered: z.boolean() });

export const PhotoMetaInput = z.object({
  caption: z.string().trim().max(200).optional(),
  sessionId: z.string().optional(),
});

/* ---------- Platform admin (global, not tied to an event) ---------- */

export const AdminSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  /** Secret in the admin session cookie. */
  token: z.string(),
  createdAt: z.string(),
});
export type Admin = z.infer<typeof AdminSchema>;
export type AttendeeRole = z.infer<typeof AttendeeRoleSchema>;

const email = z.string().trim().toLowerCase().email();

export const AdminLoginInput = z.object({ email });

export const AdminCreateInput = z.object({
  email,
  name: z.string().trim().min(1).max(100),
});

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const isoWithOffset = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, "Use an ISO date-time with offset")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date");

/** Optional link: empty → undefined; otherwise must pass `allowed` (blocks javascript: and other schemes). */
const optionalLink = (allowed: RegExp, message: string) =>
  z
    .string()
    .trim()
    .max(500)
    .optional()
    .refine((v) => !v || allowed.test(v), message)
    .transform((v) => v || undefined);

const HTTP_URL = /^https?:\/\/[^\s]+$/i;
/** http(s) URL or a same-site path like /logos/x.png (not protocol-relative //host). */
const HTTP_URL_OR_PATH = /^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i;
const optionalUrl = optionalLink(HTTP_URL, "Use a link starting with https://");
const optionalImageUrl = optionalLink(HTTP_URL_OR_PATH, "Use a link starting with https:// or a path starting with /");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Event fields an admin can set. id is generated, slug cannot change after creation. */
const EventFields = z.object({
  slug: z.string().trim().toLowerCase().min(2).max(60).regex(SLUG_PATTERN, "Lowercase letters, digits and dashes only"),
  name: z.string().trim().min(1).max(120),
  tagline: z.string().trim().max(200).default(""),
  description: z.string().trim().max(5000).default(""),
  start: isoWithOffset,
  end: isoWithOffset,
  timezone: z.string().refine(isTimeZone, "Unknown time zone"),
  venue: z
    .object({
      name: z.string().trim().min(1).max(120),
      address: z.string().trim().max(300).default(""),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      placeQuery: optionalText(200),
      mapUrl: optionalUrl,
      floorPlanUrl: optionalUrl,
    })
    .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
      message: "Provide both latitude and longitude",
      path: ["lat"],
    }),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #e20074"),
  logoUrl: optionalImageUrl,
  languages: z.array(z.string().trim().min(2).max(5)).min(1),
});

const endAfterStart = (e: { start: string; end: string }) => Date.parse(e.end) > Date.parse(e.start);

export const EventInput = EventFields.refine(endAfterStart, { message: "End must be after start", path: ["end"] });

export const EventUpdateInput = EventFields.omit({ slug: true }).refine(endAfterStart, {
  message: "End must be after start",
  path: ["end"],
});

/** Add a person to an event with a role (or change the role of someone already there). */
export const PersonInput = z.object({
  email,
  name: z.string().trim().min(1).max(100),
  role: AttendeeRoleSchema,
  country: z.string().trim().min(2).max(60).optional(),
});

export const RoleInput = z.object({ role: AttendeeRoleSchema });

/* ---------- Program editor (event organizer or platform admin) ---------- */
/* Uses optionalText / optionalLink defined above. */

export const RoomInput = z.object({
  name: z.string().trim().min(1).max(80),
  capacity: z.number().int().positive().max(100000),
  floor: optionalText(60),
});

export const TrackInput = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #2563eb"),
});

export const SpeakerInput = z.object({
  name: z.string().trim().min(1).max(100),
  title: z.string().trim().max(120).default(""),
  company: z.string().trim().max(120).default(""),
  country: z.string().trim().max(60).default(""),
  bio: z.string().trim().max(2000).default(""),
  photoUrl: optionalImageUrl,
});

/** Full replace of a session's editable fields. Schedule rules are checked by `checkSchedule`. */
export const SessionInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5000).default(""),
    type: SessionTypeSchema,
    start: isoWithOffset,
    end: isoWithOffset,
    roomId: z.string().min(1, "Pick a room"),
    trackId: optionalText(60),
    speakerIds: z.array(z.string().min(1)).max(20).default([]),
    /** Empty = the room's capacity. */
    capacity: z
      .number()
      .int()
      .positive()
      .nullish()
      .transform((v) => v ?? undefined),
    language: z.string().trim().toUpperCase().min(2).max(5).default("EN"),
    plenary: z.boolean().default(false),
    teamsJoinUrl: optionalUrl,
    /** https:// link or a file served by the app, e.g. /slides/talk.pdf. */
    slidesUrl: optionalImageUrl,
    recordingUrl: optionalImageUrl,
  })
  .refine(endAfterStart, { message: "End must be after start", path: ["end"] });

export const OrganizerCheckInInput = z
  .object({
    ticket: z.string().trim().min(1).max(200).optional(),
    attendeeId: z.string().trim().min(1).max(100).optional(),
  })
  .refine((v) => Boolean(v.ticket || v.attendeeId), {
    message: "Either ticket or attendeeId is required",
  });

/* ---------- E-mail authentication ---------- */

export const MagicLinkVerifyInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) });
export const MagicLinkLoginInput = LoginInput.extend({ next: z.string().max(1000).optional() });
export const AdminMagicLinkLoginInput = AdminLoginInput.extend({ next: z.string().max(1000).optional() });
