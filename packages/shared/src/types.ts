import type {
  Admin,
  Announcement,
  Attendee,
  EventConfig,
  Material,
  Photo,
  Question,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
  AttendeeNotification,
} from "./schemas";

/** Types shared by backend responses and frontend consumers (the API contract). */

export type SessionStats = {
  going: number;
  waitlist: number;
  checkedIn: number;
  capacity: number;
};

export type SessionWithStats = Session & { stats: SessionStats };

/** Attendee as returned to its owner (no secret tokens, but a personal calendar path). */
export type Me = Omit<Attendee, "token" | "calendarToken"> & { calendarPath: string };

export type PhotoDto = Photo & { url: string; thumbUrl: string };
export type QuestionDto = Question & { voted: boolean };

export type EventResponse = { event: EventConfig; rooms: Room[]; tracks: Track[]; speakers: Speaker[] };
export type EventsResponse = { events: EventConfig[] };
export type SessionsResponse = { sessions: SessionWithStats[] };
export type SessionResponse = { session: SessionWithStats };
export type MeResponse = { attendee: Me | null };
export type RegistrationsResponse = { registrations: Registration[] };
export type RegisterResponse = {
  registration: Registration;
  conflicts: Pick<Session, "id" | "title" | "start" | "end">[];
};
export type AnnouncementsResponse = { announcements: Announcement[] };
export type AnnouncementResponse = { announcement: Announcement };
export type PhotosResponse = {
  photos: PhotoDto[];
  /** ISO timestamp (`event.end + photoRetentionDays`) until which photos are available. */
  availableUntil?: string;
  /** True when `now` (respecting the demo clock) is past `availableUntil`. */
  expired?: boolean;
};
export type ClockResponse = { now: string; overridden: boolean };
export type NowNextResponse = { now: string; current: SessionWithStats[]; next: SessionWithStats[] };
export type QuestionsResponse = { questions: QuestionDto[] };
export type FeedbackComment = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
};

export type RatingDistribution = Record<1 | 2 | 3 | 4 | 5, number>;

export type FeedbackSummary = {
  count: number;
  average: number | null;
  /** Only returned to organizers. */
  distribution?: RatingDistribution;
  /** Only returned to organizers (non-empty comments, newest first). */
  comments?: FeedbackComment[];
};

export type SessionFeedbackSummary = {
  sessionId: string;
  count: number;
  average: number | null;
  commentCount: number;
};

export type EventFeedbackResponse = {
  totalCount: number;
  average: number | null;
  sessions: SessionFeedbackSummary[];
};

export type ApiError = { error: string; details?: unknown };

/* ---------- Platform admin ---------- */

export type AdminMe = Omit<Admin, "token">;
export type AdminMeResponse = { admin: AdminMe | null };
export type AdminsResponse = { admins: AdminMe[] };
export type AdminEventSummary = EventConfig & {
  counts: { attendees: number; organizers: number; sessions: number };
};
export type AdminEventsResponse = { events: AdminEventSummary[] };
export type AdminEventResponse = { event: EventConfig };
/** A person in an event as the admin sees them (no secret tokens). */
export type Person = Omit<Attendee, "token" | "calendarToken">;
export type PeopleResponse = { people: Person[] };
export type PersonResponse = { person: Person };

/* ---------- Program editor ---------- */

export type RoomResponse = { room: Room };
export type TrackResponse = { track: Track };
export type SpeakerResponse = { speaker: Speaker };

/* ---------- Personal notifications ---------- */

export type NotificationDto = AttendeeNotification & {
  session: Pick<Session, "id" | "title" | "start" | "end">;
};
export type NotificationsResponse = { notifications: NotificationDto[] };
/* ---------- Organizer check-in ---------- */

export type PublicAttendee = Pick<
  Attendee,
  "id" | "name" | "email" | "company" | "country" | "isExternal" | "role"
>;

export type OrganizerCheckInResponse = {
  registration: Registration;
  attendee: PublicAttendee;
  alreadyCheckedIn: boolean;
  session: SessionWithStats;
};

export type MagicLinkSentResponse = { sent: true; expiresInMinutes: number };
export type MagicLinkVerifiedResponse = { next: string };

/* ---------- Realtime feed (SSE) ---------- */

/** What changed on the server; the client only uses it to justify a re-fetch. */
export type LiveEventType = "announcement" | "sessions" | "photos" | "materials" | "event" | "reset";

export type LiveEvent = {
  type: LiveEventType;
  eventId: string;
  at: string;
};

/** First frame of the stream, sent as soon as the connection is open. */
export type LiveStreamReady = {
  eventId: string;
  at: string;
};

/* ---------- Calendar token rotation (#30) ---------- */

export type CalendarRotateResponse = {
  calendarPath: string;
};

/* ---------- Event materials (#125) ---------- */

/** A material as the API returns it: no storage path (server-only) and a download URL instead. */
export type MaterialDto = Omit<Material, "storageKey" | "extractedText"> & { url: string };

export type MaterialsResponse = { materials: MaterialDto[] };
export type MaterialResponse = { material: MaterialDto };