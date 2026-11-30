import type {
  Admin,
  Announcement,
  Attendee,
  AttendeeRole,
  EventConfig,
  Feedback,
  Material,
  Photo,
  Question,
  QuestionDto,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
} from "@hacktel/shared";

import type { SessionStats, SessionWithStats } from "@hacktel/shared";
export type { SessionStats, SessionWithStats };
import type { NotificationDto } from "@hacktel/shared";
import type { PhotoImport, PhotoMarker } from "@hacktel/shared";

export type RegisterResult =
  | { ok: true; registration: Registration; conflicts: Session[] }
  | { ok: false; reason: "not_found" | "plenary" };

/**
 * Check-in never overbooks: a walk-in (no registration) or a waitlisted attendee only gets in
 * while the session has a free seat (same capacity rule as registering); plenary is always open.
 */
export type CheckInResult =
  | { ok: true; registration: Registration }
  | { ok: false; reason: "not_found" | "full" | "waitlist" };

export type NewPhoto = {
  eventId: string;
  /** An organizer of the event or a platform admin. */
  uploader: Pick<Attendee, "id" | "name">;
  caption?: string;
  sessionId?: string;
  contentType: string;
  data: Buffer;
  /** Defaults to the real time; routes pass the (demo) clock so new posts sort with seeded ones. */
  createdAt?: string;
  /** Sticker check / import (#89). Missing status = published. */
  status?: Photo["status"];
  source?: Photo["source"];
  importId?: string;
  externalId?: string;
};

export type PhotoVariant = "full" | "thumb";

/** A PDF / PPTX uploaded by an organizer (#125). The bytes go to the file volume, the row keeps the key. */
export type NewMaterial = {
  eventId: string;
  /** An organizer of the event or a platform admin. */
  uploader: Pick<Attendee, "id" | "name">;
  sessionId?: string;
  kind: Material["kind"];
  title: string;
  description?: string;
  fileName: string;
  contentType: string;
  data: Buffer;
  /** Defaults to the real time; routes pass the (demo) clock so uploads sort with seeded ones. */
  createdAt?: string;
};

/**
 * The single seam between the app and storage.
 * MockStore implements it today; GraphStore (SharePoint lists + document
 * library via Microsoft Graph) implements the same interface later.
 * UI and API routes must only ever talk to this interface.
 */
export interface DataAdapter {
  // Event structure
  getEvent(slug: string): Promise<EventConfig | null>;
  listEvents(): Promise<EventConfig[]>;
  listRooms(eventId: string): Promise<Room[]>;
  listTracks(eventId: string): Promise<Track[]>;
  listSpeakers(eventId: string): Promise<Speaker[]>;
  listSessions(eventId: string): Promise<SessionWithStats[]>;
  getSession(sessionId: string): Promise<SessionWithStats | null>;

  // Attendees
  getAttendeeById(id: string): Promise<Attendee | null>;
  getAttendeeByEmail(eventId: string, email: string): Promise<Attendee | null>;
  getAttendeeByToken(token: string): Promise<Attendee | null>;
  createAttendee(input: Omit<Attendee, "id" | "token">): Promise<Attendee>;

  // Personal agenda
  listRegistrations(attendeeId: string): Promise<Registration[]>;
  register(attendeeId: string, sessionId: string): Promise<RegisterResult>;
  unregister(attendeeId: string, sessionId: string): Promise<void>;
  checkIn(attendeeId: string, sessionId: string): Promise<CheckInResult>;

  // Live
  /** Only published ones whose publishAt has come; pinned first. `nowIso` defaults to the real clock. */
  listAnnouncements(eventId: string, nowIso?: string): Promise<Announcement[]>;
  createAnnouncement(input: Omit<Announcement, "id" | "createdAt"> & { createdAt?: string }): Promise<Announcement>;
  listQuestions(sessionId: string, attendeeId?: string): Promise<QuestionDto[]>;
  addQuestion(input: Pick<Question, "sessionId" | "text" | "author">): Promise<Question>;
  voteQuestion(sessionId: string, questionId: string, attendeeId: string): Promise<Question | null>;
  setQuestionAnswered(sessionId: string, questionId: string, answered: boolean): Promise<Question | null>;

  // After
  listPhotos(eventId: string): Promise<Photo[]>;
  addPhoto(input: NewPhoto): Promise<Photo>;
  /** "thumb" is a small WebP preview for the gallery grid; contentType is that of the returned bytes. */
  getPhotoFile(photoId: string, variant?: PhotoVariant): Promise<{ photo: Photo; data: Buffer; contentType?: string } | null>;
  /** Deletes a photo of the given event. Returns false when it does not exist there. */
  deletePhoto(photoId: string, eventId: string): Promise<boolean>;
  addFeedback(input: Omit<Feedback, "id" | "createdAt">): Promise<Feedback>;
  listFeedback(sessionId: string): Promise<Feedback[]>;
  listEventFeedback(eventId: string): Promise<Feedback[]>;

  // Platform admin (global accounts, not tied to an event)
  listAdmins(): Promise<Admin[]>;
  getAdminByEmail(email: string): Promise<Admin | null>;
  getAdminByToken(token: string): Promise<Admin | null>;
  createAdmin(input: Pick<Admin, "email" | "name">): Promise<Admin>;
  /** Returns false when the admin does not exist. */
  deleteAdmin(adminId: string): Promise<boolean>;
  createEvent(input: Omit<EventConfig, "id">): Promise<EventConfig>;
  updateEvent(eventId: string, patch: Partial<Omit<EventConfig, "id" | "slug">>): Promise<EventConfig | null>;
  listAttendees(eventId: string): Promise<Attendee[]>;
  setAttendeeRole(attendeeId: string, role: AttendeeRole): Promise<Attendee | null>;

  // Program editor. Updates replace all editable fields; null / false = not found.
  createRoom(input: Omit<Room, "id">): Promise<Room>;
  updateRoom(roomId: string, input: Omit<Room, "id" | "eventId">): Promise<Room | null>;
  deleteRoom(roomId: string): Promise<boolean>;
  createTrack(input: Omit<Track, "id">): Promise<Track>;
  updateTrack(trackId: string, input: Omit<Track, "id" | "eventId">): Promise<Track | null>;
  deleteTrack(trackId: string): Promise<boolean>;
  createSpeaker(input: Omit<Speaker, "id">): Promise<Speaker>;
  updateSpeaker(speakerId: string, input: Omit<Speaker, "id" | "eventId">): Promise<Speaker | null>;
  deleteSpeaker(speakerId: string): Promise<boolean>;
  createSession(input: Omit<Session, "id">): Promise<SessionWithStats>;
  updateSession(sessionId: string, input: Omit<Session, "id" | "eventId">): Promise<SessionWithStats | null>;
  /** Also removes the session's registrations, questions and feedback; its photos stay in the event gallery. */
  deleteSession(sessionId: string): Promise<boolean>;

  // Personal notifications (e.g. "a seat opened up" after a waitlist promotion)
  /** Not yet dismissed and still true (the seat is still theirs), newest first. */
  listNotifications(attendeeId: string): Promise<NotificationDto[]>;
  /** Returns false when the notification does not exist or belongs to someone else. */
  dismissNotification(attendeeId: string, notificationId: string): Promise<boolean>;
  // E-mail authentication; admission and consumption must be atomic.
  reserveAuthMail(emailHash: string, limits: AuthMailLimits): Promise<boolean>;
  storeMagicLink(link: StoredMagicLink, now: number): Promise<void>;
  consumeMagicLink(hash: string, now: number): Promise<StoredMagicLink | null>;
  deleteMagicLink(hash: string): Promise<void>;
  createAuthSession(session: StoredAuthSession, now: number): Promise<void>;
  getAuthSession(hash: string, now: number): Promise<AuthIdentity | null>;
  deleteAuthSession(hash: string): Promise<void>;

  // Announcement moderation (draft / scheduled / pinned, B-4)
  /** Everything the organizer manages, drafts and future ones included, newest first. */
  listAllAnnouncements(eventId: string): Promise<Announcement[]>;
  /** Returns null when the announcement does not exist or belongs to another event. */
  updateAnnouncement(announcementId: string, eventId: string, patch: Partial<Omit<Announcement, "id" | "eventId" | "createdAt" | "author">>): Promise<Announcement | null>;
  /** Returns false when the announcement does not exist or belongs to another event. */
  deleteAnnouncement(announcementId: string, eventId: string): Promise<boolean>;

  /** Optional demo helper: wipes mutable state and restores seed data (preserving mail admission windows). */
  reset?(): Promise<void> | void;

  // "NO PHOTO" sticker check (#89, docs/PHOTO_CHECK.md)
  listPhotoMarkers(eventId: string): Promise<PhotoMarker[]>;
  addPhotoMarker(input: Omit<PhotoMarker, "id" | "createdAt" | "sizeBytes" | "active" | "storageKey"> & { data: Buffer }): Promise<PhotoMarker>;
  /** Only `active` and `label` change; null = not found in that event. */
  updatePhotoMarker(markerId: string, eventId: string, patch: Partial<Pick<PhotoMarker, "active" | "label">>): Promise<PhotoMarker | null>;
  getPhotoMarkerFile(markerId: string): Promise<{ marker: PhotoMarker; data: Buffer } | null>;
  /** Status, check result, import origin and review fields of a photo; null = not found. */
  updatePhoto(photoId: string, patch: PhotoPatch): Promise<Photo | null>;
  /** Removes the image file but keeps the record (status `discarded`, `fileDeletedAt`). */
  deletePhotoFile(photoId: string): Promise<void>;
  createPhotoImport(input: Omit<PhotoImport, "id">): Promise<PhotoImport>;
  updatePhotoImport(importId: string, patch: Partial<Omit<PhotoImport, "id" | "eventId">>): Promise<PhotoImport | null>;
  getPhotoImport(importId: string): Promise<PhotoImport | null>;
  listPhotoImports(eventId: string): Promise<PhotoImport[]>;

  // Calendar feed token rotation (#30)
  /** Look up an attendee by their dedicated calendar token (falls back to legacy token only before first rotation). */
  getAttendeeByCalendarToken(token: string): Promise<Attendee | null>;
  /** Issue a fresh calendar feed token for an attendee, invalidating the previous link; null = attendee not found. */
  rotateCalendarToken(attendeeId: string): Promise<string | null>;

  // Event materials (#125): presentations as files, uploaded by an organizer
  /** Oldest first, so the materials list keeps the order the organizer uploaded them in. */
  listMaterials(eventId: string): Promise<Material[]>;
  getMaterial(materialId: string): Promise<Material | null>;
  addMaterial(input: NewMaterial): Promise<Material>;
  /** Bytes of a material; null when the row or the file is missing. */
  getMaterialFile(materialId: string): Promise<{ material: Material; data: Buffer } | null>;
  /** Deletes the row and the file. False when the material does not belong to that event. */
  deleteMaterial(materialId: string, eventId: string): Promise<boolean>;
}

export type PhotoPatch = Partial<
  Pick<
    Photo,
    | "status"
    | "markerDetected"
    | "markerConfidence"
    | "markerId"
    | "reviewedBy"
    | "reviewedAt"
    | "fileDeletedAt"
    | "source"
    | "importId"
    | "externalId"
  >
>;

/** Authentication credentials are independent of QR/calendar tokens. Only hashes are stored. */
export type AuthIdentity = { kind: "attendee" | "admin"; id: string };
export type StoredMagicLink = AuthIdentity & { hash: string; expiresAt: number; next: string; used?: boolean };
export type StoredAuthSession = AuthIdentity & { hash: string; expiresAt: number };

export type AuthMailLimits = { perEmail: number; total: number; windowMs: number };
