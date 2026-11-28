import type {
  Announcement,
  Attendee,
  EventConfig,
  Photo,
  Question,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
} from "./schemas";

/** Types shared by backend responses and frontend consumers (the API contract). */

export type SessionStats = {
  going: number;
  waitlist: number;
  checkedIn: number;
  capacity: number;
};

export type SessionWithStats = Session & { stats: SessionStats };

/** Attendee as returned to its owner (no secret token, but a personal calendar path). */
export type Me = Omit<Attendee, "token"> & { calendarPath: string };

export type PhotoDto = Photo & { url: string };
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
export type PhotosResponse = { photos: PhotoDto[] };
export type ClockResponse = { now: string; overridden: boolean };
export type NowNextResponse = { now: string; current: SessionWithStats[]; next: SessionWithStats[] };
export type FeedbackSummary = { count: number; average: number | null };
export type QuestionsResponse = { questions: QuestionDto[] };
export type ApiError = { error: string; details?: unknown };
