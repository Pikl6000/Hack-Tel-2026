import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type pg from "pg";
import { toEventZoneIso } from "@hacktel/shared";
import type {
  Admin,
  Announcement,
  Attendee,
  AttendeeRole,
  EventConfig,
  Feedback,
  Material,
  NotificationDto,
  Photo,
  PhotoImport,
  PhotoMarker,
  Question,
  QuestionDto,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
} from "@hacktel/shared";
import type {
  AuthIdentity,
  AuthMailLimits,
  CheckInResult,
  DataAdapter,
  NewMaterial,
  NewPhoto,
  PhotoPatch,
  PhotoVariant,
  RegisterResult,
  SessionWithStats,
  StoredAuthSession,
  StoredMagicLink,
} from "./adapter";
import { createSeed } from "./seed";
import { readSeedFile } from "./seed-photos";
import { HttpError } from "../lib/http";
import { WEBP, toWebpThumb } from "../lib/images";

const id = (prefix: string) => `${prefix}-${randomBytes(6).toString("hex")}`;
const FILES_DIR = "files";
const EXTENSIONS: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
const thumbKey = (storageKey: string) => `${storageKey.replace(/\.[^./]+$/, "")}.thumb.webp`;
const AUTH_MAIL_LOCK_KEY = 74202601;

const opt = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined ? undefined : v);
const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());
const optIso = (v: Date | string | null | undefined): string | undefined => (v == null ? undefined : iso(v));

function zonedIso(v: Date | string, timeZone?: string | null): string {
  const utc = iso(v);
  if (!timeZone) return utc;
  try {
    return toEventZoneIso(utc, timeZone);
  } catch {
    return utc;
  }
}

/**
 * Ensures runtime tables not present in older Postgres volumes exist idempotently.
 * Mirrors the runtime section of db/init/01_schema.sql.
 */
const ENSURE_RUNTIME_SQL = `
DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM ('waitlist_promoted');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE auth_identity_kind AS ENUM ('attendee', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS notifications (
  "id"          varchar PRIMARY KEY,
  "attendeeId"  varchar NOT NULL REFERENCES attendees("id") ON DELETE CASCADE,
  "type"        notification_type NOT NULL,
  "sessionId"   varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "createdAt"   timestamptz NOT NULL DEFAULT now(),
  "dismissedAt" timestamptz
);
CREATE INDEX IF NOT EXISTS notifications_attendee_idx ON notifications ("attendeeId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS magic_links (
  "hash"      varchar PRIMARY KEY,
  "kind"      auth_identity_kind NOT NULL,
  "id"        varchar NOT NULL,
  "next"      varchar NOT NULL,
  "expiresAt" bigint NOT NULL,
  "used"      boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS magic_links_expires_idx ON magic_links ("expiresAt");

CREATE TABLE IF NOT EXISTS auth_sessions (
  "hash"      varchar PRIMARY KEY,
  "kind"      auth_identity_kind NOT NULL,
  "id"        varchar NOT NULL,
  "expiresAt" bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_expires_idx ON auth_sessions ("expiresAt");

CREATE TABLE IF NOT EXISTS auth_mail_admissions (
  "id"        bigserial PRIMARY KEY,
  "emailHash" varchar NOT NULL,
  "createdAt" bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_mail_admissions_created_idx ON auth_mail_admissions ("createdAt");
CREATE INDEX IF NOT EXISTS auth_mail_admissions_email_idx ON auth_mail_admissions ("emailHash", "createdAt");

-- Announcement scheduling and pinning (#79), columns added after the first schema version.
DO $$ BEGIN
  CREATE TYPE announcement_status AS ENUM ('published', 'draft', 'scheduled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS "status" announcement_status NOT NULL DEFAULT 'published';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS "publishAt" timestamptz;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS "pinned" boolean NOT NULL DEFAULT false;

-- NO PHOTO sticker check (#89), columns added after the first schema version.
ALTER TABLE events ADD COLUMN IF NOT EXISTS "photoCheckEnabled" boolean NOT NULL DEFAULT false;
ALTER TABLE photo_imports ADD COLUMN IF NOT EXISTS "photosChecked" int CHECK ("photosChecked" >= 0);
-- Skipped files per reason (#151).
ALTER TABLE photo_imports ADD COLUMN IF NOT EXISTS "photosSkippedExisting" int CHECK ("photosSkippedExisting" >= 0);
ALTER TABLE photo_imports ADD COLUMN IF NOT EXISTS "photosSkippedUnsupported" int CHECK ("photosSkippedUnsupported" >= 0);
ALTER TABLE photo_imports ADD COLUMN IF NOT EXISTS "photosSkippedTooLarge" int CHECK ("photosSkippedTooLarge" >= 0);
-- Dedicated rotatable calendar feed token (#30).
ALTER TABLE attendees ADD COLUMN IF NOT EXISTS "calendarToken" varchar UNIQUE;
`;

type Queryable = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;

/* ---------- Row mappers ---------- */

function mapEvent(r: Record<string, any>): EventConfig {
  const tz = r.timezone as string;
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    tagline: r.tagline ?? "",
    description: r.description ?? "",
    start: zonedIso(r.start, tz),
    end: zonedIso(r.end, tz),
    timezone: tz,
    venue: r.venue,
    ...(r.wifi ? { wifi: r.wifi } : {}),
    info: Array.isArray(r.info) ? r.info : [],
    brandColor: r.brandColor,
    languages: Array.isArray(r.languages) ? r.languages : ["EN"],
    ...(opt(r.logoUrl) !== undefined ? { logoUrl: r.logoUrl } : {}),
    ...(opt(r.status) !== undefined ? { status: r.status } : {}),
    ...(opt(r.secondaryColor) !== undefined ? { secondaryColor: r.secondaryColor } : {}),
    ...(opt(r.coverImageUrl) !== undefined ? { coverImageUrl: r.coverImageUrl } : {}),
    ...(opt(r.checkInEnabled) !== undefined ? { checkInEnabled: Boolean(r.checkInEnabled) } : {}),
    ...(opt(r.photoRetentionDays) !== undefined ? { photoRetentionDays: Number(r.photoRetentionDays) } : {}),
    ...(opt(r.photoSourceUrl) !== undefined ? { photoSourceUrl: r.photoSourceUrl } : {}),
    ...(opt(r.sourceEventId) !== undefined ? { sourceEventId: r.sourceEventId } : {}),
    ...(opt(r.isTemplate) !== undefined ? { isTemplate: Boolean(r.isTemplate) } : {}),
    ...(r.photoCheckEnabled ? { photoCheckEnabled: true } : {}),
  };
}

function mapRoom(r: Record<string, any>): Room {
  return {
    id: r.id,
    eventId: r.eventId,
    name: r.name,
    capacity: Number(r.capacity),
    ...(opt(r.floor) !== undefined ? { floor: r.floor } : {}),
    ...(opt(r.description) !== undefined ? { description: r.description } : {}),
  };
}

function mapTrack(r: Record<string, any>): Track {
  return {
    id: r.id,
    eventId: r.eventId,
    name: r.name,
    color: r.color,
  };
}

function mapSpeaker(r: Record<string, any>): Speaker {
  return {
    id: r.id,
    eventId: r.eventId,
    name: r.name,
    title: r.title ?? "",
    company: r.company ?? "",
    country: r.country ?? "",
    bio: r.bio ?? "",
    ...(opt(r.photoUrl) !== undefined ? { photoUrl: r.photoUrl } : {}),
  };
}

function mapSessionBase(r: Record<string, any>): Session {
  const tz = r.eventTimezone as string | undefined;
  return {
    id: r.id,
    eventId: r.eventId,
    title: r.title,
    description: r.description ?? "",
    type: r.type,
    start: zonedIso(r.start, tz),
    end: zonedIso(r.end, tz),
    roomId: r.roomId,
    ...(opt(r.trackId) !== undefined ? { trackId: r.trackId } : {}),
    speakerIds: Array.isArray(r.speakerIds) ? r.speakerIds : [],
    ...(opt(r.capacity) !== undefined ? { capacity: Number(r.capacity) } : {}),
    language: r.language ?? "EN",
    plenary: Boolean(r.plenary),
    ...(opt(r.teamsJoinUrl) !== undefined ? { teamsJoinUrl: r.teamsJoinUrl } : {}),
    ...(opt(r.slidesUrl) !== undefined ? { slidesUrl: r.slidesUrl } : {}),
    ...(opt(r.recordingUrl) !== undefined ? { recordingUrl: r.recordingUrl } : {}),
    ...(opt(r.bookingRequired) !== undefined ? { bookingRequired: Boolean(r.bookingRequired) } : {}),
  };
}

function mapSessionWithStats(r: Record<string, any>): SessionWithStats {
  return {
    ...mapSessionBase(r),
    stats: {
      going: Number(r.goingCount ?? 0),
      waitlist: Number(r.waitlistCount ?? 0),
      checkedIn: Number(r.checkedInCount ?? 0),
      capacity: Number(r.effectiveCapacity ?? 0),
    },
  };
}

function mapAttendee(r: Record<string, any>): Attendee {
  return {
    id: r.id,
    eventId: r.eventId,
    email: r.email,
    name: r.name,
    ...(opt(r.company) !== undefined ? { company: r.company } : {}),
    country: r.country ?? "",
    isExternal: Boolean(r.isExternal),
    role: r.role,
    ...(opt(r.timezone) !== undefined ? { timezone: r.timezone } : {}),
    token: r.token,
    ...(opt(r.calendarToken) !== undefined ? { calendarToken: r.calendarToken } : {}),
    ...(opt(r.checkInCode) !== undefined ? { checkInCode: r.checkInCode } : {}),
    ...(optIso(r.checkedInAt) !== undefined ? { checkedInAt: optIso(r.checkedInAt) } : {}),
    ...(optIso(r.createdAt) !== undefined ? { createdAt: optIso(r.createdAt) } : {}),
  };
}

function mapRegistration(r: Record<string, any>): Registration {
  return {
    id: r.id,
    attendeeId: r.attendeeId,
    sessionId: r.sessionId,
    status: r.status,
    createdAt: iso(r.createdAt),
    ...(optIso(r.checkedInAt) !== undefined ? { checkedInAt: optIso(r.checkedInAt) } : {}),
  };
}

function mapAnnouncement(r: Record<string, any>): Announcement {
  return {
    id: r.id,
    eventId: r.eventId,
    message: r.message,
    level: r.level,
    author: r.author,
    createdAt: iso(r.createdAt),
    status: r.status ?? "published",
    ...(optIso(r.publishAt) !== undefined ? { publishAt: optIso(r.publishAt) } : {}),
    pinned: Boolean(r.pinned),
  };
}

function mapPhoto(r: Record<string, any>): Photo {
  return {
    id: r.id,
    eventId: r.eventId,
    ...(opt(r.sessionId) !== undefined ? { sessionId: r.sessionId } : {}),
    uploaderId: r.uploaderId,
    uploaderName: r.uploaderName,
    ...(opt(r.caption) !== undefined ? { caption: r.caption } : {}),
    contentType: r.contentType,
    createdAt: iso(r.createdAt),
    ...(opt(r.source) !== undefined ? { source: r.source } : {}),
    ...(opt(r.importId) !== undefined ? { importId: r.importId } : {}),
    ...(opt(r.externalId) !== undefined ? { externalId: r.externalId } : {}),
    ...(opt(r.storageKey) !== undefined ? { storageKey: r.storageKey } : {}),
    ...(optIso(r.fileDeletedAt) !== undefined ? { fileDeletedAt: optIso(r.fileDeletedAt) } : {}),
    ...(opt(r.status) !== undefined ? { status: r.status } : {}),
    ...(opt(r.markerDetected) !== undefined ? { markerDetected: Boolean(r.markerDetected) } : {}),
    ...(opt(r.markerConfidence) !== undefined ? { markerConfidence: Number(r.markerConfidence) } : {}),
    ...(opt(r.markerId) !== undefined ? { markerId: r.markerId } : {}),
    ...(opt(r.reviewedBy) !== undefined ? { reviewedBy: r.reviewedBy } : {}),
    ...(optIso(r.reviewedAt) !== undefined ? { reviewedAt: optIso(r.reviewedAt) } : {}),
  };
}

function mapMaterial(r: Record<string, any>): Material {
  return {
    id: r.id,
    eventId: r.eventId,
    ...(opt(r.sessionId) !== undefined ? { sessionId: r.sessionId } : {}),
    kind: r.kind,
    title: r.title,
    ...(opt(r.description) !== undefined ? { description: r.description } : {}),
    fileName: r.fileName,
    storageKey: r.storageKey,
    contentType: r.contentType,
    sizeBytes: Number(r.sizeBytes),
    uploaderId: r.uploaderId,
    createdAt: zonedIso(r.createdAt),
    ...(opt(r.extractedText) !== undefined ? { extractedText: r.extractedText } : {}),
  };
}

function mapPhotoMarker(r: Record<string, any>): PhotoMarker {
  return {
    id: r.id,
    eventId: r.eventId,
    label: r.label,
    storageKey: r.storageKey,
    contentType: r.contentType,
    sizeBytes: Number(r.sizeBytes),
    active: Boolean(r.active),
    uploadedBy: r.uploadedBy,
    createdAt: iso(r.createdAt),
  };
}

function mapPhotoImport(r: Record<string, any>): PhotoImport {
  return {
    id: r.id,
    eventId: r.eventId,
    provider: r.provider,
    sourceUrl: r.sourceUrl,
    status: r.status,
    photosFound: Number(r.photosFound),
    photosImported: Number(r.photosImported),
    photosFlagged: Number(r.photosFlagged),
    ...(opt(r.error) !== undefined ? { error: r.error } : {}),
    startedBy: r.startedBy,
    startedAt: iso(r.startedAt),
    ...(optIso(r.finishedAt) !== undefined ? { finishedAt: optIso(r.finishedAt) } : {}),
    ...(opt(r.photosChecked) !== undefined ? { photosChecked: Number(r.photosChecked) } : {}),
    ...(opt(r.photosSkippedExisting) !== undefined ? { photosSkippedExisting: Number(r.photosSkippedExisting) } : {}),
    ...(opt(r.photosSkippedUnsupported) !== undefined ? { photosSkippedUnsupported: Number(r.photosSkippedUnsupported) } : {}),
    ...(opt(r.photosSkippedTooLarge) !== undefined ? { photosSkippedTooLarge: Number(r.photosSkippedTooLarge) } : {}),
  };
}

/** Photo columns `updatePhoto` may change; `undefined` clears the field (NOT NULL columns fall back to their default). */
const PHOTO_PATCH_COLUMNS: Record<keyof PhotoPatch, { cast?: string; fallback?: unknown }> = {
  status: { fallback: "published" },
  markerDetected: {},
  markerConfidence: {},
  markerId: {},
  reviewedBy: {},
  reviewedAt: { cast: "::timestamptz" },
  fileDeletedAt: { cast: "::timestamptz" },
  source: { fallback: "upload" },
  importId: {},
  externalId: {},
};

/** Import columns `updatePhotoImport` may change; `undefined` clears nullable ones and skips NOT NULL ones. */
const IMPORT_PATCH_COLUMNS: Record<string, { cast?: string; required?: boolean }> = {
  provider: { required: true },
  sourceUrl: { required: true },
  status: { required: true },
  photosFound: { required: true },
  photosImported: { required: true },
  photosFlagged: { required: true },
  error: {},
  startedBy: { required: true },
  startedAt: { cast: "::timestamptz", required: true },
  finishedAt: { cast: "::timestamptz" },
  photosChecked: {},
  photosSkippedExisting: {},
  photosSkippedUnsupported: {},
  photosSkippedTooLarge: {},
};

function mapFeedback(r: Record<string, any>): Feedback {
  return {
    id: r.id,
    sessionId: r.sessionId,
    attendeeId: r.attendeeId,
    rating: Number(r.rating),
    ...(opt(r.comment) !== undefined ? { comment: r.comment } : {}),
    createdAt: iso(r.createdAt),
  };
}

function mapAdmin(r: Record<string, any>): Admin {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    token: r.token,
    createdAt: iso(r.createdAt),
  };
}

function findSeedSqlPath(): string | undefined {
  const candidates = [
    process.env.SEED_SQL_PATH,
    path.resolve(process.cwd(), "../../db/init/02_seed.sql"),
    path.resolve(process.cwd(), "db/init/02_seed.sql"),
    "/app/db/init/02_seed.sql",
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function isPgError(err: unknown, code: string): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === code;
}

const SESSION_WITH_STATS_SELECT = `
  SELECT s.*,
         e."timezone" AS "eventTimezone",
         COALESCE(s."capacity", r."capacity", 0)::int AS "effectiveCapacity",
         COALESCE(sp."speakerIds", ARRAY[]::varchar[]) AS "speakerIds",
         COALESCE(reg."goingCount", 0)::int AS "goingCount",
         COALESCE(reg."waitlistCount", 0)::int AS "waitlistCount",
         COALESCE(reg."checkedInCount", 0)::int AS "checkedInCount"
    FROM sessions s
    JOIN events e ON e."id" = s."eventId"
    LEFT JOIN rooms r ON r."id" = s."roomId"
    LEFT JOIN LATERAL (
      SELECT ARRAY_AGG(ss."speakerId" ORDER BY ss."sortOrder" ASC, ss."speakerId" ASC) AS "speakerIds"
        FROM session_speakers ss
       WHERE ss."sessionId" = s."id"
    ) sp ON true
    LEFT JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE rg."status" IN ('going', 'checked_in'))::int AS "goingCount",
             COUNT(*) FILTER (WHERE rg."status" = 'waitlist')::int AS "waitlistCount",
             COUNT(*) FILTER (WHERE rg."status" = 'checked_in')::int AS "checkedInCount"
        FROM registrations rg
       WHERE rg."sessionId" = s."id"
    ) reg ON true
`;

/**
 * PostgreSQL implementation of DataAdapter using plain SQL (node-postgres / pg).
 * Binary photo files and WebP thumbnails live on disk under <dataDir>/files/
 * (same layout as MockStore and docs/DATABASE.md), with fallback to SEED_FILES_DIR.
 */
export class PostgresStore implements DataAdapter {
  private pool: pg.Pool;
  private dir: string;
  private readyPromise?: Promise<void>;
  private photoBlobs = new Map<string, Buffer>();
  private thumbJobs = new Map<string, Promise<Buffer | undefined>>();

  constructor(pool: pg.Pool, dataDir: string) {
    this.pool = pool;
    this.dir = dataDir;
  }

  private ensureReady(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.pool
        .query(ENSURE_RUNTIME_SQL)
        .then(() => undefined)
        .catch((err) => {
          // Retry on next request if Postgres was still starting up.
          this.readyPromise = undefined;
          throw err;
        });
    }
    return this.readyPromise;
  }

  private async withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    await this.ensureReady();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  private async query(sql: string, params?: unknown[]) {
    await this.ensureReady();
    return this.pool.query(sql, params);
  }

  /* ---------- File storage helpers (photos + thumbnails) ---------- */

  private filePath(storageKey: string) {
    return path.join(this.dir, FILES_DIR, storageKey);
  }

  private writeFile(storageKey: string, buf: Buffer) {
    try {
      const target = this.filePath(storageKey);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
    } catch {
      /* read-only filesystem fallback: stays in photoBlobs */
    }
  }

  private readFile(storageKey: string): Buffer | undefined {
    const cached = this.photoBlobs.get(storageKey);
    if (cached) return cached;
    let buf: Buffer | undefined;
    try {
      buf = fs.readFileSync(this.filePath(storageKey));
    } catch {
      buf = readSeedFile(storageKey);
      if (buf) this.writeFile(storageKey, buf);
    }
    if (buf) this.photoBlobs.set(storageKey, buf);
    return buf;
  }

  /* ---------- Event structure ---------- */

  async getEvent(slug: string): Promise<EventConfig | null> {
    const { rows } = await this.query(`SELECT * FROM events WHERE "slug" = $1`, [slug]);
    return rows[0] ? mapEvent(rows[0]) : null;
  }

  async listEvents(): Promise<EventConfig[]> {
    const { rows } = await this.query(`SELECT * FROM events ORDER BY "start" ASC, "id" ASC`);
    return rows.map(mapEvent);
  }

  async listRooms(eventId: string): Promise<Room[]> {
    const { rows } = await this.query(`SELECT * FROM rooms WHERE "eventId" = $1 ORDER BY "id" ASC`, [eventId]);
    return rows.map(mapRoom);
  }

  async listTracks(eventId: string): Promise<Track[]> {
    const { rows } = await this.query(`SELECT * FROM tracks WHERE "eventId" = $1 ORDER BY "id" ASC`, [eventId]);
    return rows.map(mapTrack);
  }

  async listSpeakers(eventId: string): Promise<Speaker[]> {
    const { rows } = await this.query(`SELECT * FROM speakers WHERE "eventId" = $1 ORDER BY "id" ASC`, [eventId]);
    return rows.map(mapSpeaker);
  }

  async listSessions(eventId: string): Promise<SessionWithStats[]> {
    const { rows } = await this.query(
      `${SESSION_WITH_STATS_SELECT} WHERE s."eventId" = $1 ORDER BY s."start" ASC, s."roomId" ASC, s."id" ASC`,
      [eventId],
    );
    return rows.map(mapSessionWithStats);
  }

  async getSession(sessionId: string): Promise<SessionWithStats | null> {
    return this.getSessionWith(this.pool, sessionId);
  }

  private async getSessionWith(db: Queryable, sessionId: string): Promise<SessionWithStats | null> {
    if (db === this.pool) await this.ensureReady();
    const { rows } = await db.query(`${SESSION_WITH_STATS_SELECT} WHERE s."id" = $1`, [sessionId]);
    return rows[0] ? mapSessionWithStats(rows[0]) : null;
  }

  /* ---------- Attendees ---------- */

  async getAttendeeById(attendeeId: string): Promise<Attendee | null> {
    const { rows } = await this.query(`SELECT * FROM attendees WHERE lower("id") = lower($1)`, [attendeeId]);
    return rows[0] ? mapAttendee(rows[0]) : null;
  }

  async getAttendeeByEmail(eventId: string, email: string): Promise<Attendee | null> {
    const { rows } = await this.query(`SELECT * FROM attendees WHERE "eventId" = $1 AND lower("email") = lower($2)`, [
      eventId,
      email,
    ]);
    return rows[0] ? mapAttendee(rows[0]) : null;
  }

  async getAttendeeByToken(token: string): Promise<Attendee | null> {
    const { rows } = await this.query(`SELECT * FROM attendees WHERE "token" = $1`, [token]);
    return rows[0] ? mapAttendee(rows[0]) : null;
  }

  async getAttendeeByCalendarToken(token: string): Promise<Attendee | null> {
    const { rows } = await this.query(
      `SELECT * FROM attendees WHERE "calendarToken" = $1 OR ("calendarToken" IS NULL AND "token" = $1)`,
      [token],
    );
    return rows[0] ? mapAttendee(rows[0]) : null;
  }

  async rotateCalendarToken(attendeeId: string): Promise<string | null> {
    const nextToken = randomBytes(24).toString("hex");
    const { rows } = await this.query(
      `UPDATE attendees SET "calendarToken" = $2 WHERE "id" = $1 RETURNING "calendarToken"`,
      [attendeeId, nextToken],
    );
    return (rows[0]?.calendarToken as string | undefined) ?? null;
  }

  async createAttendee(input: Omit<Attendee, "id" | "token">): Promise<Attendee> {
    const attendeeId = id("a");
    const token = randomBytes(16).toString("hex");
    const calendarToken = input.calendarToken ?? randomBytes(24).toString("hex");
    const { rows } = await this.query(
      `INSERT INTO attendees (
         "id", "eventId", "email", "name", "company", "country",
         "isExternal", "role", "timezone", "token", "calendarToken", "checkInCode", "checkedInAt", "createdAt"
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, COALESCE($14::timestamptz, now()))
       RETURNING *`,
      [
        attendeeId,
        input.eventId,
        input.email.toLowerCase(),
        input.name,
        input.company ?? null,
        input.country,
        input.isExternal,
        input.role,
        input.timezone ?? null,
        token,
        calendarToken,
        input.checkInCode ?? null,
        input.checkedInAt ?? null,
        input.createdAt ?? null,
      ],
    );
    return mapAttendee(rows[0]);
  }

  /* ---------- Personal agenda ---------- */

  async listRegistrations(attendeeId: string): Promise<Registration[]> {
    const { rows } = await this.query(
      `SELECT * FROM registrations WHERE "attendeeId" = $1 ORDER BY "createdAt" ASC, "id" ASC`,
      [attendeeId],
    );
    return rows.map(mapRegistration);
  }

  async register(attendeeId: string, sessionId: string): Promise<RegisterResult> {
    return this.withTransaction(async (client) => {
      // Lock the session row so concurrent bookings serialize capacity checks cleanly.
      const sRes = await client.query(
        `SELECT s.*, r."capacity" AS "roomCapacity", e."timezone" AS "eventTimezone"
           FROM sessions s
           JOIN events e ON e."id" = s."eventId"
           LEFT JOIN rooms r ON r."id" = s."roomId"
          WHERE s."id" = $1
          FOR UPDATE OF s`,
        [sessionId],
      );
      const sessionRow = sRes.rows[0];
      if (!sessionRow) return { ok: false, reason: "not_found" };
      if (sessionRow.plenary) return { ok: false, reason: "plenary" };

      const conflictsRes = await client.query(
        `SELECT s2.*,
                e."timezone" AS "eventTimezone",
                COALESCE(sp."speakerIds", ARRAY[]::varchar[]) AS "speakerIds"
           FROM registrations rg
           JOIN sessions s2 ON s2."id" = rg."sessionId"
           JOIN events e ON e."id" = s2."eventId"
           LEFT JOIN LATERAL (
             SELECT ARRAY_AGG(ss."speakerId" ORDER BY ss."sortOrder" ASC, ss."speakerId" ASC) AS "speakerIds"
               FROM session_speakers ss
              WHERE ss."sessionId" = s2."id"
           ) sp ON true
          WHERE rg."attendeeId" = $1
            AND rg."sessionId" <> $2
            AND s2."start" < $3
            AND $4 < s2."end"
          ORDER BY s2."start" ASC, s2."id" ASC`,
        [attendeeId, sessionId, sessionRow.end, sessionRow.start],
      );
      const conflicts = conflictsRes.rows.map(mapSessionBase);

      const existingRes = await client.query(
        `SELECT * FROM registrations WHERE "attendeeId" = $1 AND "sessionId" = $2`,
        [attendeeId, sessionId],
      );
      if (existingRes.rows[0]) {
        return { ok: true, registration: mapRegistration(existingRes.rows[0]), conflicts };
      }

      const countRes = await client.query(
        `SELECT COUNT(*)::int AS "goingCount"
           FROM registrations
          WHERE "sessionId" = $1 AND "status" IN ('going', 'checked_in')`,
        [sessionId],
      );
      const goingCount = Number(countRes.rows[0].goingCount ?? 0);
      const capacity = Number(sessionRow.capacity ?? sessionRow.roomCapacity ?? 0);
      const status = goingCount < capacity ? "going" : "waitlist";

      const insRes = await client.query(
        `INSERT INTO registrations ("id", "attendeeId", "sessionId", "status", "createdAt")
         VALUES ($1, $2, $3, $4, now())
         RETURNING *`,
        [id("reg"), attendeeId, sessionId, status],
      );
      return { ok: true, registration: mapRegistration(insRes.rows[0]), conflicts };
    });
  }

  private async promoteInTx(client: pg.PoolClient, reg: { id: string; attendeeId: string; sessionId: string }) {
    await client.query(`UPDATE registrations SET "status" = 'going' WHERE "id" = $1`, [reg.id]);
    const pending = await client.query(
      `SELECT 1 FROM notifications
        WHERE "attendeeId" = $1 AND "sessionId" = $2 AND "dismissedAt" IS NULL
        LIMIT 1`,
      [reg.attendeeId, reg.sessionId],
    );
    if (pending.rows.length > 0) return;
    await client.query(
      `INSERT INTO notifications ("id", "attendeeId", "type", "sessionId", "createdAt")
       VALUES ($1, $2, 'waitlist_promoted', $3, now())`,
      [id("nt"), reg.attendeeId, reg.sessionId],
    );
  }

  private async fillFromWaitlistInTx(client: pg.PoolClient, sessionId: string) {
    const sRes = await client.query(
      `SELECT COALESCE(s."capacity", r."capacity", 0)::int AS "capacity"
         FROM sessions s
         LEFT JOIN rooms r ON r."id" = s."roomId"
        WHERE s."id" = $1
        FOR UPDATE OF s`,
      [sessionId],
    );
    if (!sRes.rows[0]) return;
    const capacity = Number(sRes.rows[0].capacity);
    const goingRes = await client.query(
      `SELECT COUNT(*)::int AS "going"
         FROM registrations
        WHERE "sessionId" = $1 AND "status" IN ('going', 'checked_in')`,
      [sessionId],
    );
    const freeSeats = capacity - Number(goingRes.rows[0].going ?? 0);
    if (freeSeats <= 0) return;

    const waitingRes = await client.query(
      `SELECT "id", "attendeeId", "sessionId"
         FROM registrations
        WHERE "sessionId" = $1 AND "status" = 'waitlist'
        ORDER BY "createdAt" ASC, "id" ASC
        LIMIT $2
        FOR UPDATE`,
      [sessionId, freeSeats],
    );
    for (const row of waitingRes.rows) {
      await this.promoteInTx(client, row);
    }
  }

  async unregister(attendeeId: string, sessionId: string): Promise<void> {
    await this.withTransaction(async (client) => {
      await client.query(`SELECT "id" FROM sessions WHERE "id" = $1 FOR UPDATE`, [sessionId]);
      const delRes = await client.query(
        `DELETE FROM registrations WHERE "attendeeId" = $1 AND "sessionId" = $2 RETURNING "status"`,
        [attendeeId, sessionId],
      );
      const removed = delRes.rows[0];
      if (removed && removed.status !== "waitlist") {
        // Promote from waitlist (FIFO) only when going is now strictly below capacity.
        await this.fillFromWaitlistInTx(client, sessionId);
      }
    });
  }

  async checkIn(attendeeId: string, sessionId: string): Promise<CheckInResult> {
    return this.withTransaction(async (client): Promise<CheckInResult> => {
      // Lock the session row so concurrent check-ins and bookings serialize the capacity check.
      const sRes = await client.query(
        `SELECT s."plenary", s."capacity", r."capacity" AS "roomCapacity"
           FROM sessions s
           LEFT JOIN rooms r ON r."id" = s."roomId"
          WHERE s."id" = $1
          FOR UPDATE OF s`,
        [sessionId],
      );
      const sessionRow = sRes.rows[0];
      if (!sessionRow) return { ok: false, reason: "not_found" };
      const existingRes = await client.query(
        `SELECT "status" FROM registrations WHERE "attendeeId" = $1 AND "sessionId" = $2`,
        [attendeeId, sessionId],
      );
      const existing = existingRes.rows[0] as { status: string } | undefined;
      // A walk-in or a waitlisted attendee takes a seat, so they only get in while one is free.
      if (!sessionRow.plenary && existing?.status !== "going" && existing?.status !== "checked_in") {
        const countRes = await client.query(
          `SELECT COUNT(*)::int AS "goingCount"
             FROM registrations
            WHERE "sessionId" = $1 AND "status" IN ('going', 'checked_in')`,
          [sessionId],
        );
        const goingCount = Number(countRes.rows[0].goingCount ?? 0);
        const capacity = Number(sessionRow.capacity ?? sessionRow.roomCapacity ?? 0);
        if (goingCount >= capacity) return { ok: false, reason: existing ? "waitlist" : "full" };
      }
      const { rows } = await client.query(
        `INSERT INTO registrations ("id", "attendeeId", "sessionId", "status", "createdAt", "checkedInAt")
         VALUES ($1, $2, $3, 'checked_in', now(), now())
         ON CONFLICT ("attendeeId", "sessionId") DO UPDATE
           SET "status" = 'checked_in',
               "checkedInAt" = COALESCE(registrations."checkedInAt", now())
         RETURNING *`,
        [id("reg"), attendeeId, sessionId],
      );
      return { ok: true, registration: mapRegistration(rows[0]) };
    });
  }

  /* ---------- Live ---------- */

  async listAnnouncements(eventId: string, nowIso?: string): Promise<Announcement[]> {
    const now = nowIso ?? new Date().toISOString();
    const { rows } = await this.query(
      `SELECT *
         FROM announcements
        WHERE "eventId" = $1
          AND "status" <> 'draft'
          AND ("publishAt" IS NULL OR "publishAt" <= $2::timestamptz)
        ORDER BY "pinned" DESC, COALESCE("publishAt", "createdAt") DESC`,
      [eventId, now],
    );
    return rows.map(mapAnnouncement);
  }

  async listAllAnnouncements(eventId: string): Promise<Announcement[]> {
    const { rows } = await this.query(
      `SELECT * FROM announcements WHERE "eventId" = $1 ORDER BY "createdAt" DESC`,
      [eventId],
    );
    return rows.map(mapAnnouncement);
  }

  async createAnnouncement(
    input: Omit<Announcement, "id" | "createdAt"> & { createdAt?: string },
  ): Promise<Announcement> {
    const status = input.status ?? "published";
    const publishAt = status === "published" ? null : (input.publishAt ?? null);
    const { rows } = await this.query(
      `INSERT INTO announcements ("id", "eventId", "message", "level", "author", "createdAt", "status", "publishAt", "pinned")
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()), $7, $8::timestamptz, $9)
       RETURNING *`,
      [
        id("an"),
        input.eventId,
        input.message,
        input.level,
        input.author,
        input.createdAt ?? null,
        status,
        publishAt,
        input.pinned ?? false,
      ],
    );
    return mapAnnouncement(rows[0]);
  }

  async updateAnnouncement(
    announcementId: string,
    eventId: string,
    patch: Partial<Omit<Announcement, "id" | "eventId" | "createdAt" | "author">>,
  ): Promise<Announcement | null> {
    return this.withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM announcements WHERE "id" = $1 AND "eventId" = $2 FOR UPDATE`,
        [announcementId, eventId],
      );
      if (!existing.rows[0]) return null;
      const cur = mapAnnouncement(existing.rows[0]);
      const nextStatus = "status" in patch && patch.status !== undefined ? patch.status : cur.status;
      const nextPublishAt =
        nextStatus === "published"
          ? null
          : "publishAt" in patch
            ? (patch.publishAt ?? null)
            : (cur.publishAt ?? null);
      const { rows } = await client.query(
        `UPDATE announcements
            SET "message" = $1,
                "level" = $2,
                "status" = $3,
                "publishAt" = $4::timestamptz,
                "pinned" = $5
          WHERE "id" = $6 AND "eventId" = $7
         RETURNING *`,
        [
          patch.message ?? cur.message,
          patch.level ?? cur.level,
          nextStatus,
          nextPublishAt,
          patch.pinned ?? cur.pinned,
          announcementId,
          eventId,
        ],
      );
      return rows[0] ? mapAnnouncement(rows[0]) : null;
    });
  }

  async deleteAnnouncement(announcementId: string, eventId: string): Promise<boolean> {
    const { rowCount } = await this.query(
      `DELETE FROM announcements WHERE "id" = $1 AND "eventId" = $2`,
      [announcementId, eventId],
    );
    return (rowCount ?? 0) > 0;
  }

  async listQuestions(sessionId: string, attendeeId?: string): Promise<QuestionDto[]> {
    const { rows } = await this.query(
      `SELECT q."id", q."sessionId", q."text", q."author", q."answered", q."createdAt",
              COUNT(v."attendeeId")::int AS "votes",
              COALESCE(BOOL_OR(v."attendeeId" = $2), false) AS "voted"
         FROM questions q
         LEFT JOIN question_votes v ON v."questionId" = q."id"
        WHERE q."sessionId" = $1
        GROUP BY q."id"
        ORDER BY "votes" DESC, q."createdAt" ASC`,
      [sessionId, attendeeId ?? null],
    );
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      text: r.text,
      author: r.author,
      answered: Boolean(r.answered),
      createdAt: iso(r.createdAt),
      votes: Number(r.votes),
      voted: Boolean(r.voted),
    }));
  }

  async addQuestion(input: Pick<Question, "sessionId" | "text" | "author">): Promise<Question> {
    const { rows } = await this.query(
      `INSERT INTO questions ("id", "sessionId", "text", "author", "answered", "createdAt")
       VALUES ($1, $2, $3, $4, false, now())
       RETURNING *`,
      [id("q"), input.sessionId, input.text, input.author],
    );
    const r = rows[0];
    return {
      id: r.id,
      sessionId: r.sessionId,
      text: r.text,
      author: r.author,
      answered: Boolean(r.answered),
      createdAt: iso(r.createdAt),
      votes: 0,
    };
  }

  private async getQuestionWithVotes(db: Queryable, sessionId: string, questionId: string): Promise<Question | null> {
    const { rows } = await db.query(
      `SELECT q."id", q."sessionId", q."text", q."author", q."answered", q."createdAt",
              COUNT(v."attendeeId")::int AS "votes"
         FROM questions q
         LEFT JOIN question_votes v ON v."questionId" = q."id"
        WHERE q."sessionId" = $1 AND q."id" = $2
        GROUP BY q."id"`,
      [sessionId, questionId],
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      sessionId: r.sessionId,
      text: r.text,
      author: r.author,
      answered: Boolean(r.answered),
      createdAt: iso(r.createdAt),
      votes: Number(r.votes),
    };
  }

  async voteQuestion(sessionId: string, questionId: string, attendeeId: string): Promise<Question | null> {
    return this.withTransaction(async (client) => {
      const exists = await client.query(`SELECT 1 FROM questions WHERE "id" = $1 AND "sessionId" = $2`, [
        questionId,
        sessionId,
      ]);
      if (exists.rows.length === 0) return null;
      await client.query(
        `INSERT INTO question_votes ("questionId", "attendeeId") VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [questionId, attendeeId],
      );
      return this.getQuestionWithVotes(client, sessionId, questionId);
    });
  }

  async setQuestionAnswered(sessionId: string, questionId: string, answered: boolean): Promise<Question | null> {
    return this.withTransaction(async (client) => {
      const upd = await client.query(
        `UPDATE questions SET "answered" = $1 WHERE "id" = $2 AND "sessionId" = $3 RETURNING "id"`,
        [answered, questionId, sessionId],
      );
      if (upd.rows.length === 0) return null;
      return this.getQuestionWithVotes(client, sessionId, questionId);
    });
  }

  /* ---------- After (photos + feedback) ---------- */

  async listPhotos(eventId: string): Promise<Photo[]> {
    // All statuses, like MockStore: routes filter (gallery = published, review queue = flagged / pending_check, #89).
    const { rows } = await this.query(
      `SELECT * FROM photos WHERE "eventId" = $1 ORDER BY "createdAt" DESC`,
      [eventId],
    );
    return rows.map(mapPhoto);
  }

  async addPhoto(input: NewPhoto): Promise<Photo> {
    const photoId = id("ph");
    const storageKey = `photos/${input.eventId}/${photoId}.${EXTENSIONS[input.contentType] ?? "bin"}`;
    this.photoBlobs.set(storageKey, input.data);
    this.writeFile(storageKey, input.data);
    try {
      const { rows } = await this.query(
        `INSERT INTO photos (
           "id", "eventId", "sessionId", "uploaderId", "uploaderName",
           "caption", "contentType", "createdAt", "source", "storageKey", "status",
           "importId", "externalId"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()), $10, $9, $11, $12, $13)
         RETURNING *`,
        [
          photoId,
          input.eventId,
          input.sessionId ?? null,
          input.uploader.id,
          input.uploader.name,
          input.caption ?? null,
          input.contentType,
          input.createdAt ?? null,
          storageKey,
          input.source ?? "upload",
          input.status ?? "published",
          input.importId ?? null,
          input.externalId ?? null,
        ],
      );
      return mapPhoto(rows[0]);
    } catch (err) {
      this.photoBlobs.delete(storageKey);
      try {
        fs.unlinkSync(this.filePath(storageKey));
      } catch {
        /* ignore cleanup errors */
      }
      throw err;
    }
  }

  async getPhotoFile(
    photoId: string,
    variant: PhotoVariant = "full",
  ): Promise<{ photo: Photo; data: Buffer; contentType?: string } | null> {
    const { rows } = await this.query(`SELECT * FROM photos WHERE "id" = $1`, [photoId]);
    if (!rows[0]) return null;
    const photo = mapPhoto(rows[0]);
    if (!photo.storageKey || photo.status === "expired" || photo.status === "discarded" || photo.fileDeletedAt) return null;
    const full = this.readFile(photo.storageKey);
    if (!full) return null;
    if (variant === "full") return { photo, data: full, contentType: photo.contentType };

    const tKey = thumbKey(photo.storageKey);
    const thumb = this.readFile(tKey) ?? (await this.makeThumb(photo.id, tKey, full));
    if (!thumb) return { photo, data: full, contentType: photo.contentType };
    return { photo, data: thumb, contentType: WEBP };
  }

  private makeThumb(photoId: string, tKey: string, full: Buffer) {
    let job = this.thumbJobs.get(tKey);
    if (!job) {
      job = toWebpThumb(full)
        .then(async (thumb) => {
          // If the photo was deleted while sharp was running, do not write an orphan thumbnail.
          const exists = await this.query(`SELECT 1 FROM photos WHERE "id" = $1`, [photoId]);
          if (exists.rows.length === 0) return undefined;
          this.photoBlobs.set(tKey, thumb);
          this.writeFile(tKey, thumb);
          return thumb;
        })
        .catch(() => undefined)
        .finally(() => this.thumbJobs.delete(tKey));
      this.thumbJobs.set(tKey, job);
    }
    return job;
  }

  async deletePhoto(photoId: string, eventId: string): Promise<boolean> {
    const { rows } = await this.query(
      `DELETE FROM photos WHERE "id" = $1 AND "eventId" = $2 RETURNING "storageKey"`,
      [photoId, eventId],
    );
    if (!rows[0]) return false;
    const storageKey = rows[0].storageKey as string | null;
    if (storageKey) {
      for (const k of [storageKey, thumbKey(storageKey)]) {
        this.photoBlobs.delete(k);
        try {
          fs.unlinkSync(this.filePath(k));
        } catch {
          /* file might only exist in seed folder or memory */
        }
      }
    }
    return true;
  }


  /* ---------- Event materials (#125) ---------- */

  async listMaterials(eventId: string): Promise<Material[]> {
    const { rows } = await this.query(
      `SELECT * FROM materials WHERE "eventId" = $1 ORDER BY "createdAt" ASC, "id" ASC`,
      [eventId],
    );
    return rows.map(mapMaterial);
  }

  async getMaterial(materialId: string): Promise<Material | null> {
    const { rows } = await this.query(`SELECT * FROM materials WHERE "id" = $1`, [materialId]);
    return rows[0] ? mapMaterial(rows[0]) : null;
  }

  async addMaterial(input: NewMaterial): Promise<Material> {
    const materialId = id("mat");
    const storageKey = `materials/${input.eventId}/${materialId}.${EXTENSIONS[input.contentType] ?? "bin"}`;
    this.photoBlobs.set(storageKey, input.data);
    this.writeFile(storageKey, input.data);
    try {
      const { rows } = await this.query(
        `INSERT INTO materials (
           "id", "eventId", "sessionId", "kind", "title", "description", "fileName",
           "storageKey", "contentType", "sizeBytes", "uploaderId", "createdAt"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::timestamptz, now()))
         RETURNING *`,
        [
          materialId,
          input.eventId,
          input.sessionId ?? null,
          input.kind,
          input.title,
          input.description ?? null,
          input.fileName,
          storageKey,
          input.contentType,
          input.data.byteLength,
          input.uploader.id,
          input.createdAt ?? null,
        ],
      );
      return mapMaterial(rows[0]);
    } catch (err) {
      this.photoBlobs.delete(storageKey);
      try {
        fs.unlinkSync(this.filePath(storageKey));
      } catch {
        /* ignore cleanup errors */
      }
      throw err;
    }
  }

  async getMaterialFile(materialId: string): Promise<{ material: Material; data: Buffer } | null> {
    const { rows } = await this.query(`SELECT * FROM materials WHERE "id" = $1`, [materialId]);
    if (!rows[0]) return null;
    const material = mapMaterial(rows[0]);
    const data = this.readFile(material.storageKey);
    if (!data) return null;
    return { material, data };
  }

  async deleteMaterial(materialId: string, eventId: string): Promise<boolean> {
    const { rows } = await this.query(
      `DELETE FROM materials WHERE "id" = $1 AND "eventId" = $2 RETURNING "storageKey"`,
      [materialId, eventId],
    );
    if (!rows[0]) return false;
    const storageKey = rows[0].storageKey as string | null;
    if (storageKey) {
      this.photoBlobs.delete(storageKey);
      try {
        fs.unlinkSync(this.filePath(storageKey));
      } catch {
        /* file might only exist in the seed folder or in memory */
      }
    }
    return true;
  }

  async addFeedback(input: Omit<Feedback, "id" | "createdAt">): Promise<Feedback> {
    const { rows } = await this.query(
      `INSERT INTO feedback ("id", "sessionId", "attendeeId", "rating", "comment", "createdAt")
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT ("sessionId", "attendeeId") DO UPDATE
         SET "id" = EXCLUDED."id",
             "rating" = EXCLUDED."rating",
             "comment" = EXCLUDED."comment",
             "createdAt" = EXCLUDED."createdAt"
       RETURNING *`,
      [id("fb"), input.sessionId, input.attendeeId, input.rating, input.comment ?? null],
    );
    return mapFeedback(rows[0]);
  }

  async listFeedback(sessionId: string): Promise<Feedback[]> {
    const { rows } = await this.query(
      `SELECT * FROM feedback WHERE "sessionId" = $1 ORDER BY "createdAt" ASC, "id" ASC`,
      [sessionId],
    );
    return rows.map(mapFeedback);
  }

  async listEventFeedback(eventId: string): Promise<Feedback[]> {
    const { rows } = await this.query(
      `SELECT f.*
         FROM feedback f
         JOIN sessions s ON s."id" = f."sessionId"
        WHERE s."eventId" = $1
        ORDER BY f."createdAt" ASC, f."id" ASC`,
      [eventId],
    );
    return rows.map(mapFeedback);
  }

  /* ---------- Platform admin ---------- */

  async listAdmins(): Promise<Admin[]> {
    const { rows } = await this.query(`SELECT * FROM admins ORDER BY "createdAt" ASC, "id" ASC`);
    return rows.map(mapAdmin);
  }

  async getAdminByEmail(email: string): Promise<Admin | null> {
    const { rows } = await this.query(`SELECT * FROM admins WHERE lower("email") = lower($1)`, [email]);
    return rows[0] ? mapAdmin(rows[0]) : null;
  }

  async getAdminByToken(token: string): Promise<Admin | null> {
    const { rows } = await this.query(`SELECT * FROM admins WHERE "token" = $1`, [token]);
    return rows[0] ? mapAdmin(rows[0]) : null;
  }

  async createAdmin(input: Pick<Admin, "email" | "name">): Promise<Admin> {
    const { rows } = await this.query(
      `INSERT INTO admins ("id", "email", "name", "token", "createdAt")
       VALUES ($1, $2, $3, $4, now())
       RETURNING *`,
      [id("adm"), input.email.toLowerCase(), input.name, randomBytes(16).toString("hex")],
    );
    return mapAdmin(rows[0]);
  }

  async deleteAdmin(adminId: string): Promise<boolean> {
    const { rowCount } = await this.query(`DELETE FROM admins WHERE "id" = $1`, [adminId]);
    return (rowCount ?? 0) > 0;
  }

  async createEvent(input: Omit<EventConfig, "id">): Promise<EventConfig> {
    // Zod treats a missing status as published; set it explicitly because the DB column defaults to draft.
    const status = input.status ?? "published";
    const { rows } = await this.query(
      `INSERT INTO events (
         "id", "slug", "name", "tagline", "description", "start", "end", "timezone",
         "venue", "wifi", "info", "brandColor", "languages", "logoUrl",
         "status", "secondaryColor", "coverImageUrl", "checkInEnabled",
         "photoRetentionDays", "photoSourceUrl", "sourceEventId", "isTemplate",
         "photoCheckEnabled"
       )
       VALUES (
         $1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8,
         $9::jsonb, $10::jsonb, $11::jsonb, $12, $13::jsonb, $14,
         $15, $16, $17, $18,
         $19, $20, $21, $22,
         $23
       )
       RETURNING *`,
      [
        id("ev"),
        input.slug,
        input.name,
        input.tagline,
        input.description,
        input.start,
        input.end,
        input.timezone,
        JSON.stringify(input.venue),
        input.wifi ? JSON.stringify(input.wifi) : null,
        JSON.stringify(input.info ?? []),
        input.brandColor,
        JSON.stringify(input.languages ?? ["EN"]),
        input.logoUrl ?? null,
        status,
        input.secondaryColor ?? null,
        input.coverImageUrl ?? null,
        input.checkInEnabled ?? false,
        input.photoRetentionDays ?? 14,
        input.photoSourceUrl ?? null,
        input.sourceEventId ?? null,
        input.isTemplate ?? false,
        input.photoCheckEnabled ?? false,
      ],
    );
    return mapEvent(rows[0]);
  }

  async updateEvent(
    eventId: string,
    patch: Partial<Omit<EventConfig, "id" | "slug">>,
  ): Promise<EventConfig | null> {
    return this.withTransaction(async (client) => {
      const curRes = await client.query(`SELECT * FROM events WHERE "id" = $1 FOR UPDATE`, [eventId]);
      if (!curRes.rows[0]) return null;
      const cur = mapEvent(curRes.rows[0]);
      // Use `'key' in patch` so explicit `undefined` (e.g. cleared wifi / logoUrl) sets NULL.
      const merged: EventConfig = { ...cur, ...patch, id: cur.id, slug: cur.slug };
      const { rows } = await client.query(
        `UPDATE events
            SET "name" = $1,
                "tagline" = $2,
                "description" = $3,
                "start" = $4::timestamptz,
                "end" = $5::timestamptz,
                "timezone" = $6,
                "venue" = $7::jsonb,
                "wifi" = $8::jsonb,
                "info" = $9::jsonb,
                "brandColor" = $10,
                "languages" = $11::jsonb,
                "logoUrl" = $12,
                "status" = $13,
                "secondaryColor" = $14,
                "coverImageUrl" = $15,
                "checkInEnabled" = $16,
                "photoRetentionDays" = $17,
                "photoSourceUrl" = $18,
                "sourceEventId" = $19,
                "isTemplate" = $20,
                "photoCheckEnabled" = $22
          WHERE "id" = $21
         RETURNING *`,
        [
          merged.name,
          merged.tagline,
          merged.description,
          merged.start,
          merged.end,
          merged.timezone,
          JSON.stringify(merged.venue),
          merged.wifi ? JSON.stringify(merged.wifi) : null,
          JSON.stringify(merged.info ?? []),
          merged.brandColor,
          JSON.stringify(merged.languages ?? ["EN"]),
          merged.logoUrl ?? null,
          merged.status ?? "published",
          merged.secondaryColor ?? null,
          merged.coverImageUrl ?? null,
          merged.checkInEnabled ?? false,
          merged.photoRetentionDays ?? 14,
          merged.photoSourceUrl ?? null,
          merged.sourceEventId ?? null,
          merged.isTemplate ?? false,
          eventId,
          merged.photoCheckEnabled ?? false,
        ],
      );
      return rows[0] ? mapEvent(rows[0]) : null;
    });
  }

  async listAttendees(eventId: string): Promise<Attendee[]> {
    const { rows } = await this.query(`SELECT * FROM attendees WHERE "eventId" = $1 ORDER BY "id" ASC`, [eventId]);
    return rows.map(mapAttendee);
  }

  async setAttendeeRole(attendeeId: string, role: AttendeeRole): Promise<Attendee | null> {
    const { rows } = await this.query(
      `UPDATE attendees SET "role" = $1 WHERE "id" = $2 RETURNING *`,
      [role, attendeeId],
    );
    return rows[0] ? mapAttendee(rows[0]) : null;
  }

  /* ---------- Program editor ---------- */

  async createRoom(input: Omit<Room, "id">): Promise<Room> {
    const { rows } = await this.query(
      `INSERT INTO rooms ("id", "eventId", "name", "capacity", "floor", "description")
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [id("r"), input.eventId, input.name, input.capacity, input.floor ?? null, input.description ?? null],
    );
    return mapRoom(rows[0]);
  }

  async updateRoom(roomId: string, input: Omit<Room, "id" | "eventId">): Promise<Room | null> {
    return this.withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE rooms
            SET "name" = $1, "capacity" = $2, "floor" = $3, "description" = $4
          WHERE "id" = $5
         RETURNING *`,
        [input.name, input.capacity, input.floor ?? null, input.description ?? null, roomId],
      );
      if (!rows[0]) return null;
      const sessionsRes = await client.query(`SELECT "id" FROM sessions WHERE "roomId" = $1 ORDER BY "start" ASC`, [
        roomId,
      ]);
      for (const s of sessionsRes.rows) {
        await this.fillFromWaitlistInTx(client, s.id);
      }
      return mapRoom(rows[0]);
    });
  }

  async deleteRoom(roomId: string): Promise<boolean> {
    const { rowCount } = await this.query(`DELETE FROM rooms WHERE "id" = $1`, [roomId]);
    return (rowCount ?? 0) > 0;
  }

  async createTrack(input: Omit<Track, "id">): Promise<Track> {
    const { rows } = await this.query(
      `INSERT INTO tracks ("id", "eventId", "name", "color") VALUES ($1, $2, $3, $4) RETURNING *`,
      [id("tr"), input.eventId, input.name, input.color],
    );
    return mapTrack(rows[0]);
  }

  async updateTrack(trackId: string, input: Omit<Track, "id" | "eventId">): Promise<Track | null> {
    const { rows } = await this.query(
      `UPDATE tracks SET "name" = $1, "color" = $2 WHERE "id" = $3 RETURNING *`,
      [input.name, input.color, trackId],
    );
    return rows[0] ? mapTrack(rows[0]) : null;
  }

  async deleteTrack(trackId: string): Promise<boolean> {
    const { rowCount } = await this.query(`DELETE FROM tracks WHERE "id" = $1`, [trackId]);
    return (rowCount ?? 0) > 0;
  }

  async createSpeaker(input: Omit<Speaker, "id">): Promise<Speaker> {
    const { rows } = await this.query(
      `INSERT INTO speakers ("id", "eventId", "name", "title", "company", "country", "bio", "photoUrl")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        id("sp"),
        input.eventId,
        input.name,
        input.title,
        input.company,
        input.country,
        input.bio,
        input.photoUrl ?? null,
      ],
    );
    return mapSpeaker(rows[0]);
  }

  async updateSpeaker(speakerId: string, input: Omit<Speaker, "id" | "eventId">): Promise<Speaker | null> {
    const { rows } = await this.query(
      `UPDATE speakers
          SET "name" = $1, "title" = $2, "company" = $3, "country" = $4, "bio" = $5, "photoUrl" = $6
        WHERE "id" = $7
       RETURNING *`,
      [input.name, input.title, input.company, input.country, input.bio, input.photoUrl ?? null, speakerId],
    );
    return rows[0] ? mapSpeaker(rows[0]) : null;
  }

  async deleteSpeaker(speakerId: string): Promise<boolean> {
    const { rowCount } = await this.query(`DELETE FROM speakers WHERE "id" = $1`, [speakerId]);
    return (rowCount ?? 0) > 0;
  }

  private async replaceSessionSpeakers(client: pg.PoolClient, sessionId: string, speakerIds: string[]) {
    await client.query(`DELETE FROM session_speakers WHERE "sessionId" = $1`, [sessionId]);
    const unique = [...new Set(speakerIds)];
    for (let i = 0; i < unique.length; i++) {
      await client.query(
        `INSERT INTO session_speakers ("sessionId", "speakerId", "sortOrder") VALUES ($1, $2, $3)`,
        [sessionId, unique[i], i],
      );
    }
  }

  async createSession(input: Omit<Session, "id">): Promise<SessionWithStats> {
    try {
      return await this.withTransaction(async (client) => {
        const sessionId = id("s");
        await client.query(
          `INSERT INTO sessions (
             "id", "eventId", "title", "description", "type", "start", "end",
             "roomId", "trackId", "capacity", "language", "plenary",
             "teamsJoinUrl", "slidesUrl", "recordingUrl", "bookingRequired"
           )
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            sessionId,
            input.eventId,
            input.title,
            input.description,
            input.type,
            input.start,
            input.end,
            input.roomId,
            input.trackId ?? null,
            input.capacity ?? null,
            input.language,
            input.plenary,
            input.teamsJoinUrl ?? null,
            input.slidesUrl ?? null,
            input.recordingUrl ?? null,
            input.bookingRequired ?? input.capacity !== undefined,
          ],
        );
        await this.replaceSessionSpeakers(client, sessionId, input.speakerIds);
        return (await this.getSessionWith(client, sessionId))!;
      });
    } catch (err) {
      if (isPgError(err, "23P01")) {
        throw new HttpError(409, "Room is already booked during this time");
      }
      throw err;
    }
  }

  async updateSession(sessionId: string, input: Omit<Session, "id" | "eventId">): Promise<SessionWithStats | null> {
    try {
      return await this.withTransaction(async (client) => {
        const upd = await client.query(
          `UPDATE sessions
              SET "title" = $1,
                  "description" = $2,
                  "type" = $3,
                  "start" = $4::timestamptz,
                  "end" = $5::timestamptz,
                  "roomId" = $6,
                  "trackId" = $7,
                  "capacity" = $8,
                  "language" = $9,
                  "plenary" = $10,
                  "teamsJoinUrl" = $11,
                  "slidesUrl" = $12,
                  "recordingUrl" = $13,
                  "bookingRequired" = $14
            WHERE "id" = $15
           RETURNING "id"`,
          [
            input.title,
            input.description,
            input.type,
            input.start,
            input.end,
            input.roomId,
            input.trackId ?? null,
            input.capacity ?? null,
            input.language,
            input.plenary,
            input.teamsJoinUrl ?? null,
            input.slidesUrl ?? null,
            input.recordingUrl ?? null,
            input.bookingRequired ?? input.capacity !== undefined,
            sessionId,
          ],
        );
        if (upd.rows.length === 0) return null;
        await this.replaceSessionSpeakers(client, sessionId, input.speakerIds);
        await this.fillFromWaitlistInTx(client, sessionId);
        return this.getSessionWith(client, sessionId);
      });
    } catch (err) {
      if (isPgError(err, "23P01")) {
        throw new HttpError(409, "Room is already booked during this time");
      }
      throw err;
    }
  }

  async deleteSession(sessionId: string): Promise<boolean> {
    // ON DELETE CASCADE clears registrations, questions, feedback, notifications and session_speakers;
    // photos.sessionId has ON DELETE SET NULL so gallery photos stay in the event.
    const { rowCount } = await this.query(`DELETE FROM sessions WHERE "id" = $1`, [sessionId]);
    return (rowCount ?? 0) > 0;
  }

  /* ---------- Personal notifications ---------- */

  async listNotifications(attendeeId: string): Promise<NotificationDto[]> {
    const { rows } = await this.query(
      `SELECT n."id", n."attendeeId", n."type", n."sessionId", n."createdAt", n."dismissedAt",
              s."title" AS "sessionTitle", s."start" AS "sessionStart", s."end" AS "sessionEnd",
              e."timezone" AS "eventTimezone"
         FROM notifications n
         JOIN sessions s ON s."id" = n."sessionId"
         JOIN events e ON e."id" = s."eventId"
         JOIN registrations rg ON rg."attendeeId" = n."attendeeId" AND rg."sessionId" = n."sessionId"
        WHERE n."attendeeId" = $1
          AND n."dismissedAt" IS NULL
          AND rg."status" <> 'waitlist'
        ORDER BY n."createdAt" DESC, n."id" DESC`,
      [attendeeId],
    );
    return rows.map((r) => ({
      id: r.id,
      attendeeId: r.attendeeId,
      type: r.type,
      sessionId: r.sessionId,
      createdAt: iso(r.createdAt),
      ...(optIso(r.dismissedAt) !== undefined ? { dismissedAt: optIso(r.dismissedAt) } : {}),
      session: {
        id: r.sessionId,
        title: r.sessionTitle,
        start: zonedIso(r.sessionStart, r.eventTimezone),
        end: zonedIso(r.sessionEnd, r.eventTimezone),
      },
    }));
  }

  async dismissNotification(attendeeId: string, notificationId: string): Promise<boolean> {
    const { rowCount } = await this.query(
      `UPDATE notifications
          SET "dismissedAt" = COALESCE("dismissedAt", now())
        WHERE "id" = $1 AND "attendeeId" = $2`,
      [notificationId, attendeeId],
    );
    return (rowCount ?? 0) > 0;
  }

  /* ---------- E-mail authentication ---------- */

  async reserveAuthMail(emailHash: string, limits: AuthMailLimits): Promise<boolean> {
    return this.withTransaction(async (client) => {
      // Serialize concurrent admissions across processes with a transaction-scoped advisory lock.
      await client.query(`SELECT pg_advisory_xact_lock($1)`, [AUTH_MAIL_LOCK_KEY]);
      const now = Date.now();
      const cutoff = now - limits.windowMs;
      await client.query(`DELETE FROM auth_mail_admissions WHERE "createdAt" <= $1`, [cutoff]);
      const counts = await client.query(
        `SELECT COUNT(*)::int AS "total",
                COUNT(*) FILTER (WHERE "emailHash" = $1)::int AS "perEmail"
           FROM auth_mail_admissions`,
        [emailHash],
      );
      const total = Number(counts.rows[0].total ?? 0);
      const perEmail = Number(counts.rows[0].perEmail ?? 0);
      if (total >= limits.total || perEmail >= limits.perEmail) return false;
      await client.query(
        `INSERT INTO auth_mail_admissions ("emailHash", "createdAt") VALUES ($1, $2)`,
        [emailHash, now],
      );
      return true;
    });
  }

  async storeMagicLink(link: StoredMagicLink, now: number): Promise<void> {
    await this.withTransaction(async (client) => {
      await client.query(`DELETE FROM magic_links WHERE "expiresAt" <= $1`, [now]);
      await client.query(
        `INSERT INTO magic_links ("hash", "kind", "id", "next", "expiresAt", "used")
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT ("hash") DO UPDATE
           SET "kind" = EXCLUDED."kind",
               "id" = EXCLUDED."id",
               "next" = EXCLUDED."next",
               "expiresAt" = EXCLUDED."expiresAt",
               "used" = EXCLUDED."used"`,
        [link.hash, link.kind, link.id, link.next, link.expiresAt, Boolean(link.used)],
      );
    });
  }

  async consumeMagicLink(hash: string, now: number): Promise<StoredMagicLink | null> {
    const { rows } = await this.query(
      `UPDATE magic_links
          SET "used" = true
        WHERE "hash" = $1 AND NOT "used" AND "expiresAt" > $2
       RETURNING "hash", "kind", "id", "next", "expiresAt", "used"`,
      [hash, now],
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      hash: r.hash,
      kind: r.kind,
      id: r.id,
      next: r.next,
      expiresAt: Number(r.expiresAt),
      used: Boolean(r.used),
    };
  }

  async deleteMagicLink(hash: string): Promise<void> {
    await this.query(`DELETE FROM magic_links WHERE "hash" = $1`, [hash]);
  }

  async createAuthSession(session: StoredAuthSession, now: number): Promise<void> {
    await this.withTransaction(async (client) => {
      await client.query(`DELETE FROM auth_sessions WHERE "expiresAt" <= $1`, [now]);
      await client.query(
        `INSERT INTO auth_sessions ("hash", "kind", "id", "expiresAt")
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("hash") DO UPDATE
           SET "kind" = EXCLUDED."kind",
               "id" = EXCLUDED."id",
               "expiresAt" = EXCLUDED."expiresAt"`,
        [session.hash, session.kind, session.id, session.expiresAt],
      );
    });
  }

  async getAuthSession(hash: string, now: number): Promise<AuthIdentity | null> {
    const { rows } = await this.query(
      `SELECT "kind", "id" FROM auth_sessions WHERE "hash" = $1 AND "expiresAt" > $2`,
      [hash, now],
    );
    if (!rows[0]) return null;
    return { kind: rows[0].kind, id: rows[0].id };
  }

  async deleteAuthSession(hash: string): Promise<void> {
    await this.query(`DELETE FROM auth_sessions WHERE "hash" = $1`, [hash]);
  }

  /* ---------- Demo reset ---------- */

  /** Wipes mutable tables (keeping mail admission limits) and restores the demo seed + files. */
  /* ---------- "NO PHOTO" sticker check (#89, docs/PHOTO_CHECK.md) ---------- */

  async listPhotoMarkers(eventId: string): Promise<PhotoMarker[]> {
    const { rows } = await this.query(`SELECT * FROM photo_markers WHERE "eventId" = $1 ORDER BY "createdAt"`, [eventId]);
    return rows.map(mapPhotoMarker);
  }

  async addPhotoMarker(
    input: Omit<PhotoMarker, "id" | "createdAt" | "sizeBytes" | "active" | "storageKey"> & { data: Buffer },
  ): Promise<PhotoMarker> {
    const { data, ...meta } = input;
    const markerId = id("pm");
    const storageKey = `photo-markers/${meta.eventId}/${markerId}.${EXTENSIONS[meta.contentType] ?? "bin"}`;
    this.photoBlobs.set(storageKey, data);
    this.writeFile(storageKey, data);
    try {
      const { rows } = await this.query(
        `INSERT INTO photo_markers ("id", "eventId", "label", "storageKey", "contentType", "sizeBytes", "active", "uploadedBy")
         VALUES ($1, $2, $3, $4, $5, $6, true, $7)
         RETURNING *`,
        [markerId, meta.eventId, meta.label, storageKey, meta.contentType, data.length, meta.uploadedBy],
      );
      return mapPhotoMarker(rows[0]);
    } catch (err) {
      this.photoBlobs.delete(storageKey);
      try {
        fs.unlinkSync(this.filePath(storageKey));
      } catch {
        /* ignore cleanup errors */
      }
      throw err;
    }
  }

  async updatePhotoMarker(
    markerId: string,
    eventId: string,
    patch: Partial<Pick<PhotoMarker, "active" | "label">>,
  ): Promise<PhotoMarker | null> {
    const { rows } = await this.query(
      `UPDATE photo_markers
          SET "active" = COALESCE($3, "active"),
              "label" = COALESCE($4, "label")
        WHERE "id" = $1 AND "eventId" = $2
       RETURNING *`,
      [markerId, eventId, patch.active ?? null, patch.label ?? null],
    );
    return rows[0] ? mapPhotoMarker(rows[0]) : null;
  }

  async getPhotoMarkerFile(markerId: string): Promise<{ marker: PhotoMarker; data: Buffer } | null> {
    const { rows } = await this.query(`SELECT * FROM photo_markers WHERE "id" = $1`, [markerId]);
    if (!rows[0]) return null;
    const marker = mapPhotoMarker(rows[0]);
    const data = this.readFile(marker.storageKey);
    return data ? { marker, data } : null;
  }

  async updatePhoto(photoId: string, patch: PhotoPatch): Promise<Photo | null> {
    const sets: string[] = [];
    const params: unknown[] = [photoId];
    for (const [key, value] of Object.entries(patch) as [keyof PhotoPatch, unknown][]) {
      const column = PHOTO_PATCH_COLUMNS[key];
      if (!column) continue;
      params.push(value === undefined ? (column.fallback ?? null) : value);
      sets.push(`"${key}" = $${params.length}${column.cast ?? ""}`);
    }
    const { rows } = sets.length
      ? await this.query(`UPDATE photos SET ${sets.join(", ")} WHERE "id" = $1 RETURNING *`, params)
      : await this.query(`SELECT * FROM photos WHERE "id" = $1`, [photoId]);
    return rows[0] ? mapPhoto(rows[0]) : null;
  }

  async deletePhotoFile(photoId: string): Promise<void> {
    // Only the file goes; the record stays (the caller sets status / fileDeletedAt via updatePhoto).
    const { rows } = await this.query(`SELECT "storageKey" FROM photos WHERE "id" = $1`, [photoId]);
    const storageKey: string | null | undefined = rows[0]?.storageKey;
    if (!storageKey) return;
    for (const k of [storageKey, thumbKey(storageKey)]) {
      this.photoBlobs.delete(k);
      try {
        fs.unlinkSync(this.filePath(k));
      } catch {
        /* already gone, in-memory only or never written */
      }
    }
  }

  async createPhotoImport(input: Omit<PhotoImport, "id">): Promise<PhotoImport> {
    const { rows } = await this.query(
      `INSERT INTO photo_imports (
         "id", "eventId", "provider", "sourceUrl", "status", "photosFound", "photosImported",
         "photosFlagged", "error", "startedBy", "startedAt", "finishedAt", "photosChecked",
         "photosSkippedExisting", "photosSkippedUnsupported", "photosSkippedTooLarge"
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz, $12::timestamptz, $13, $14, $15, $16)
       RETURNING *`,
      [
        id("imp"),
        input.eventId,
        input.provider,
        input.sourceUrl,
        input.status,
        input.photosFound,
        input.photosImported,
        input.photosFlagged,
        input.error ?? null,
        input.startedBy,
        input.startedAt,
        input.finishedAt ?? null,
        input.photosChecked ?? null,
        input.photosSkippedExisting ?? null,
        input.photosSkippedUnsupported ?? null,
        input.photosSkippedTooLarge ?? null,
      ],
    );
    return mapPhotoImport(rows[0]);
  }

  async updatePhotoImport(
    importId: string,
    patch: Partial<Omit<PhotoImport, "id" | "eventId">>,
  ): Promise<PhotoImport | null> {
    const sets: string[] = [];
    const params: unknown[] = [importId];
    for (const [key, value] of Object.entries(patch)) {
      const column = IMPORT_PATCH_COLUMNS[key];
      if (!column || (value === undefined && column.required)) continue;
      params.push(value ?? null);
      sets.push(`"${key}" = $${params.length}${column.cast ?? ""}`);
    }
    const { rows } = sets.length
      ? await this.query(`UPDATE photo_imports SET ${sets.join(", ")} WHERE "id" = $1 RETURNING *`, params)
      : await this.query(`SELECT * FROM photo_imports WHERE "id" = $1`, [importId]);
    return rows[0] ? mapPhotoImport(rows[0]) : null;
  }

  async getPhotoImport(importId: string): Promise<PhotoImport | null> {
    const { rows } = await this.query(`SELECT * FROM photo_imports WHERE "id" = $1`, [importId]);
    return rows[0] ? mapPhotoImport(rows[0]) : null;
  }

  async listPhotoImports(eventId: string): Promise<PhotoImport[]> {
    const { rows } = await this.query(
      `SELECT * FROM photo_imports WHERE "eventId" = $1 ORDER BY "startedAt" DESC`,
      [eventId],
    );
    return rows.map(mapPhotoImport);
  }

  async reset(): Promise<void> {
    this.photoBlobs.clear();
    for (const dir of [FILES_DIR, "photos"]) {
      try {
        fs.rmSync(path.join(this.dir, dir), { recursive: true, force: true });
      } catch {
        /* ignore cleanup errors on read-only fs */
      }
    }

    await this.withTransaction(async (client) => {
      // auth_mail_admissions is intentionally preserved so mail-abuse windows survive demo resets.
      await client.query(`
        TRUNCATE TABLE
          notifications,
          magic_links,
          auth_sessions,
          feedback,
          materials,
          photos,
          photo_markers,
          photo_imports,
          question_votes,
          questions,
          announcements,
          registrations,
          attendees,
          session_speakers,
          sessions,
          speakers,
          map_features,
          rooms,
          floors,
          tracks,
          events,
          admins
        CASCADE
      `);
      // Also clear pgvector AI chunks when the vector table has been initialized.
      await client.query(`
        DO $$
        BEGIN
          IF to_regclass('public.ai_chunks') IS NOT NULL THEN
            TRUNCATE TABLE ai_chunks;
          END IF;
        END $$;
      `);

      const seedPath = findSeedSqlPath();
      if (seedPath) {
        const raw = fs.readFileSync(seedPath, "utf8");
        const body = raw
          .replace(/^\s*BEGIN;\s*$/m, "")
          .replace(/^\s*COMMIT;\s*$/m, "");
        await client.query(body);
      } else {
        await this.insertFallbackSeed(client);
      }
    });

    // Hydrate seeded photo, photo-marker and material bytes back into the data volume (best effort).
    const { rows } = await this.query(`
      SELECT "storageKey" FROM photos WHERE "storageKey" IS NOT NULL
      UNION ALL
      SELECT "storageKey" FROM photo_markers WHERE "storageKey" IS NOT NULL
      UNION ALL
      SELECT "storageKey" FROM materials WHERE "storageKey" IS NOT NULL
    `);
    for (const row of rows) {
      const key = row.storageKey as string;
      const buf = readSeedFile(key);
      if (buf) this.writeFile(key, buf);
    }
  }

  /** Fallback when 02_seed.sql is not present on disk: loads createSeed() directly. */
  private async insertFallbackSeed(client: pg.PoolClient) {
    const seed = createSeed();
    for (const a of seed.admins) {
      await client.query(
        `INSERT INTO admins ("id", "email", "name", "token", "createdAt") VALUES ($1, $2, $3, $4, $5::timestamptz)`,
        [a.id, a.email.toLowerCase(), a.name, a.token, a.createdAt],
      );
    }
    for (const e of seed.events) {
      await client.query(
        `INSERT INTO events (
           "id", "slug", "name", "tagline", "description", "start", "end", "timezone",
           "venue", "wifi", "info", "brandColor", "languages", "logoUrl", "status"
         )
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13::jsonb, $14, 'published')`,
        [
          e.id,
          e.slug,
          e.name,
          e.tagline,
          e.description,
          e.start,
          e.end,
          e.timezone,
          JSON.stringify(e.venue),
          e.wifi ? JSON.stringify(e.wifi) : null,
          JSON.stringify(e.info),
          e.brandColor,
          JSON.stringify(e.languages),
          e.logoUrl ?? null,
        ],
      );
    }
    for (const tr of seed.tracks) {
      await client.query(`INSERT INTO tracks ("id", "eventId", "name", "color") VALUES ($1, $2, $3, $4)`, [
        tr.id,
        tr.eventId,
        tr.name,
        tr.color,
      ]);
    }
    for (const r of seed.rooms) {
      await client.query(
        `INSERT INTO rooms ("id", "eventId", "name", "capacity", "floor") VALUES ($1, $2, $3, $4, $5)`,
        [r.id, r.eventId, r.name, r.capacity, r.floor ?? null],
      );
    }
    for (const sp of seed.speakers) {
      await client.query(
        `INSERT INTO speakers ("id", "eventId", "name", "title", "company", "country", "bio", "photoUrl")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [sp.id, sp.eventId, sp.name, sp.title, sp.company, sp.country, sp.bio, sp.photoUrl ?? null],
      );
    }
    for (const s of seed.sessions) {
      await client.query(
        `INSERT INTO sessions (
           "id", "eventId", "title", "description", "type", "start", "end", "roomId", "trackId",
           "capacity", "language", "plenary", "teamsJoinUrl", "slidesUrl", "recordingUrl", "bookingRequired"
         )
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          s.id,
          s.eventId,
          s.title,
          s.description,
          s.type,
          s.start,
          s.end,
          s.roomId,
          s.trackId ?? null,
          s.capacity ?? null,
          s.language,
          s.plenary,
          s.teamsJoinUrl ?? null,
          s.slidesUrl ?? null,
          s.recordingUrl ?? null,
          s.capacity !== undefined,
        ],
      );
      for (let i = 0; i < s.speakerIds.length; i++) {
        await client.query(
          `INSERT INTO session_speakers ("sessionId", "speakerId", "sortOrder") VALUES ($1, $2, $3)`,
          [s.id, s.speakerIds[i], i],
        );
      }
    }
    for (const a of seed.attendees) {
      await client.query(
        `INSERT INTO attendees ("id", "eventId", "email", "name", "company", "country", "isExternal", "role", "timezone", "token")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          a.id,
          a.eventId,
          a.email.toLowerCase(),
          a.name,
          a.company ?? null,
          a.country,
          a.isExternal,
          a.role,
          a.timezone ?? null,
          a.token,
        ],
      );
    }
    for (const rg of seed.registrations) {
      await client.query(
        `INSERT INTO registrations ("id", "attendeeId", "sessionId", "status", "createdAt")
         VALUES ($1, $2, $3, $4, $5::timestamptz)`,
        [rg.id, rg.attendeeId, rg.sessionId, rg.status, rg.createdAt],
      );
    }
    for (const an of seed.announcements) {
      await client.query(
        `INSERT INTO announcements ("id", "eventId", "message", "level", "author", "createdAt", "status", "publishAt", "pinned")
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7, $8::timestamptz, $9)`,
        [
          an.id,
          an.eventId,
          an.message,
          an.level,
          an.author,
          an.createdAt,
          an.status ?? "published",
          an.publishAt ?? null,
          an.pinned ?? false,
        ],
      );
    }
    for (const p of seed.photos) {
      await client.query(
        `INSERT INTO photos (
           "id", "eventId", "sessionId", "uploaderId", "uploaderName",
           "caption", "contentType", "createdAt", "source", "storageKey", "status"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, 'local', $9, 'published')`,
        [
          p.id,
          p.eventId,
          p.sessionId ?? null,
          p.uploaderId,
          p.uploaderName,
          p.caption ?? null,
          p.contentType,
          p.createdAt,
          p.storageKey ?? null,
        ],
      );
    }
  }
}
