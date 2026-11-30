-- Beyond the Agenda (Hack-Tel-2026): PostgreSQL schema
-- Source: docs/schema.dbml, documentation: docs/DATABASE.md
-- Runs automatically on the first start of the postgres container
-- (files in /docker-entrypoint-initdb.d run in alphabetical order).
--
-- Column names are camelCase and quoted, identical to the Zod schemas in
-- packages/shared, so `SELECT *` rows map 1:1 to the API types.

CREATE EXTENSION IF NOT EXISTS btree_gist; -- needed for the room double-booking exclusion constraint

-------------------------------------------------------------------------------
-- Enums
-------------------------------------------------------------------------------
CREATE TYPE event_status        AS ENUM ('draft', 'published', 'archived');
CREATE TYPE attendee_role       AS ENUM ('attendee', 'speaker', 'organizer');
CREATE TYPE session_type        AS ENUM ('keynote', 'talk', 'workshop', 'panel', 'break', 'networking');
CREATE TYPE registration_status AS ENUM ('going', 'waitlist', 'checked_in');
CREATE TYPE announcement_level  AS ENUM ('info', 'warning');
CREATE TYPE announcement_status AS ENUM ('published', 'draft', 'scheduled');
CREATE TYPE map_feature_kind    AS ENUM ('room', 'poi');
CREATE TYPE poi_kind            AS ENUM ('entrance', 'toilet', 'canteen', 'cloakroom', 'info_desk', 'elevator', 'stairs', 'other');
CREATE TYPE photo_status        AS ENUM ('pending_check', 'published', 'flagged', 'discarded', 'expired');
CREATE TYPE photo_source        AS ENUM ('upload', 'sharepoint', 'google_drive', 'local');
CREATE TYPE import_status       AS ENUM ('running', 'done', 'failed');
CREATE TYPE material_kind       AS ENUM ('slides', 'document', 'other');
CREATE TYPE notification_type   AS ENUM ('waitlist_promoted');
CREATE TYPE auth_identity_kind  AS ENUM ('attendee', 'admin');

-------------------------------------------------------------------------------
-- Platform
-------------------------------------------------------------------------------
CREATE TABLE admins (
  "id"        varchar PRIMARY KEY,
  "email"     varchar NOT NULL UNIQUE,
  "name"      varchar NOT NULL,
  "token"     varchar NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

-------------------------------------------------------------------------------
-- Event structure
-------------------------------------------------------------------------------
CREATE TABLE events (
  "id"                 varchar PRIMARY KEY,
  "slug"               varchar NOT NULL UNIQUE CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  "name"               varchar NOT NULL,
  "tagline"            varchar NOT NULL DEFAULT '',
  "description"        text    NOT NULL DEFAULT '',
  "start"              timestamptz NOT NULL,
  "end"                timestamptz NOT NULL,
  "timezone"           varchar NOT NULL,
  "venue"              jsonb   NOT NULL,                 -- {name, address, lat?, lng?, placeQuery?, mapUrl?, floorPlanUrl?}
  "wifi"               jsonb,                            -- {ssid, password}
  "info"               jsonb   NOT NULL DEFAULT '[]',    -- [{title, body}]
  "brandColor"         varchar NOT NULL CHECK ("brandColor" ~ '^#[0-9a-fA-F]{6}$'),
  "languages"          jsonb   NOT NULL DEFAULT '["EN"]',
  "logoUrl"            varchar,
  -- new
  "status"             event_status NOT NULL DEFAULT 'draft',
  "secondaryColor"     varchar CHECK ("secondaryColor" ~ '^#[0-9a-fA-F]{6}$'),
  "coverImageUrl"      varchar,
  "checkInEnabled"     boolean NOT NULL DEFAULT false,
  "photoRetentionDays" int     DEFAULT 14 CHECK ("photoRetentionDays" >= 0),
  "photoSourceUrl"     varchar,
  "sourceEventId"      varchar REFERENCES events("id") ON DELETE SET NULL,
  "isTemplate"         boolean NOT NULL DEFAULT false,
  "photoCheckEnabled"  boolean NOT NULL DEFAULT false,   -- NO PHOTO sticker check before publishing (#89)
  CHECK ("end" > "start")
);

CREATE TABLE tracks (
  "id"      varchar PRIMARY KEY,
  "eventId" varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "name"    varchar NOT NULL,
  "color"   varchar NOT NULL
);
CREATE INDEX tracks_event_idx ON tracks ("eventId");

CREATE TABLE floors (
  "id"           varchar PRIMARY KEY,
  "eventId"      varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "name"         varchar NOT NULL,
  "level"        int     NOT NULL,
  "planImageUrl" varchar NOT NULL,
  "planWidth"    int     NOT NULL CHECK ("planWidth" > 0),
  "planHeight"   int     NOT NULL CHECK ("planHeight" > 0),
  UNIQUE ("eventId", "level")
);

CREATE TABLE rooms (
  "id"          varchar PRIMARY KEY,
  "eventId"     varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "name"        varchar NOT NULL,
  "capacity"    int     NOT NULL CHECK ("capacity" > 0),
  "floor"       varchar,           -- free-text label kept for compatibility
  "description" varchar
);
CREATE INDEX rooms_event_idx ON rooms ("eventId");

CREATE TABLE map_features (
  "id"       varchar PRIMARY KEY,
  "floorId"  varchar NOT NULL REFERENCES floors("id") ON DELETE CASCADE,
  "kind"     map_feature_kind NOT NULL,
  "roomId"   varchar UNIQUE REFERENCES rooms("id") ON DELETE CASCADE,
  "poiKind"  poi_kind,
  "label"    varchar,
  -- GeoJSON geometry in image pixels of the floor plan, origin top-left:
  --   room: {"type":"Polygon","coordinates":[[[x,y],...]]}   poi: {"type":"Point","coordinates":[x,y]}
  "geometry" jsonb NOT NULL,
  CHECK (("kind" = 'room' AND "roomId" IS NOT NULL AND "geometry"->>'type' = 'Polygon')
      OR ("kind" = 'poi'  AND "poiKind" IS NOT NULL AND "geometry"->>'type' = 'Point'))
);
CREATE INDEX map_features_floor_idx ON map_features ("floorId");

CREATE TABLE speakers (
  "id"       varchar PRIMARY KEY,
  "eventId"  varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "name"     varchar NOT NULL,
  "title"    varchar NOT NULL DEFAULT '',
  "company"  varchar NOT NULL DEFAULT '',
  "country"  varchar NOT NULL DEFAULT '',
  "bio"      text    NOT NULL DEFAULT '',
  "photoUrl" varchar
);
CREATE INDEX speakers_event_idx ON speakers ("eventId");

CREATE TABLE sessions (
  "id"              varchar PRIMARY KEY,
  "eventId"         varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "title"           varchar NOT NULL,
  "description"     text    NOT NULL DEFAULT '',
  "type"            session_type NOT NULL,
  "start"           timestamptz NOT NULL,
  "end"             timestamptz NOT NULL,
  "roomId"          varchar NOT NULL REFERENCES rooms("id") ON DELETE RESTRICT,
  "trackId"         varchar REFERENCES tracks("id") ON DELETE SET NULL,
  "capacity"        int CHECK ("capacity" > 0),
  "language"        varchar NOT NULL DEFAULT 'EN',
  "plenary"         boolean NOT NULL DEFAULT false,
  "teamsJoinUrl"    varchar,
  "slidesUrl"       varchar,
  "recordingUrl"    varchar,
  -- new
  "bookingRequired" boolean NOT NULL DEFAULT false,
  CHECK ("end" > "start"),
  -- O-06 / R1: a room can never be double-booked. '[)' lets 11:00-end and 11:00-start touch.
  CONSTRAINT sessions_no_room_overlap
    EXCLUDE USING gist ("roomId" WITH =, tstzrange("start", "end", '[)') WITH &&)
);
CREATE INDEX sessions_event_start_idx ON sessions ("eventId", "start");

CREATE TABLE session_speakers (
  "sessionId" varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "speakerId" varchar NOT NULL REFERENCES speakers("id") ON DELETE CASCADE,
  "sortOrder" int NOT NULL DEFAULT 0,
  PRIMARY KEY ("sessionId", "speakerId")
);
CREATE INDEX session_speakers_speaker_idx ON session_speakers ("speakerId");

-------------------------------------------------------------------------------
-- Participants
-------------------------------------------------------------------------------
CREATE TABLE attendees (
  "id"          varchar PRIMARY KEY,
  "eventId"     varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "email"       varchar NOT NULL CHECK ("email" = lower("email")),
  "name"        varchar NOT NULL,
  "company"     varchar,
  "country"     varchar NOT NULL DEFAULT '',
  "isExternal"  boolean NOT NULL DEFAULT false,
  "role"        attendee_role NOT NULL DEFAULT 'attendee',
  "timezone"    varchar,
  "token"       varchar NOT NULL UNIQUE,
  "calendarToken" varchar UNIQUE,
  -- new
  "checkInCode" varchar UNIQUE,
  "checkedInAt" timestamptz,
  "createdAt"   timestamptz DEFAULT now(),
  UNIQUE ("eventId", "email")
);

CREATE TABLE registrations (
  "id"          varchar PRIMARY KEY,
  "attendeeId"  varchar NOT NULL REFERENCES attendees("id") ON DELETE CASCADE,
  "sessionId"   varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "status"      registration_status NOT NULL,
  "createdAt"   timestamptz NOT NULL DEFAULT now(),
  "checkedInAt" timestamptz,
  UNIQUE ("attendeeId", "sessionId")
);
CREATE INDEX registrations_session_status_idx ON registrations ("sessionId", "status");

-------------------------------------------------------------------------------
-- Live
-------------------------------------------------------------------------------
CREATE TABLE announcements (
  "id"        varchar PRIMARY KEY,
  "eventId"   varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "message"   varchar(500) NOT NULL,
  "level"     announcement_level NOT NULL DEFAULT 'info',
  "author"    varchar NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "status"    announcement_status NOT NULL DEFAULT 'published',
  "publishAt" timestamptz,
  "pinned"    boolean NOT NULL DEFAULT false
);
CREATE INDEX announcements_event_idx ON announcements ("eventId", "createdAt" DESC);

CREATE TABLE questions (
  "id"        varchar PRIMARY KEY,
  "sessionId" varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "text"      varchar(500) NOT NULL,
  "author"    varchar NOT NULL,
  "answered"  boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX questions_session_idx ON questions ("sessionId");

CREATE TABLE question_votes (
  "questionId" varchar NOT NULL REFERENCES questions("id") ON DELETE CASCADE,
  "attendeeId" varchar NOT NULL REFERENCES attendees("id") ON DELETE CASCADE,
  PRIMARY KEY ("questionId", "attendeeId")
);

-------------------------------------------------------------------------------
-- After / archive
-------------------------------------------------------------------------------
CREATE TABLE photo_imports (
  "id"             varchar PRIMARY KEY,
  "eventId"        varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "provider"       photo_source NOT NULL CHECK ("provider" <> 'upload'),
  "sourceUrl"      varchar NOT NULL,
  "status"         import_status NOT NULL DEFAULT 'running',
  "photosFound"    int NOT NULL DEFAULT 0,
  "photosImported" int NOT NULL DEFAULT 0,
  "photosFlagged"  int NOT NULL DEFAULT 0,
  "photosChecked"  int CHECK ("photosChecked" >= 0),   -- photos the sticker check has finished (#89)
  "photosSkippedExisting"    int CHECK ("photosSkippedExisting" >= 0),    -- skipped: already in the event (#151)
  "photosSkippedUnsupported" int CHECK ("photosSkippedUnsupported" >= 0), -- skipped: not JPEG/PNG/WebP or unreadable (#151)
  "photosSkippedTooLarge"    int CHECK ("photosSkippedTooLarge" >= 0),    -- skipped: larger than 10 MB (#151)
  "error"          varchar,
  "startedBy"      varchar NOT NULL,
  "startedAt"      timestamptz NOT NULL DEFAULT now(),
  "finishedAt"     timestamptz
);

-- Reference images of the "do not photograph" marker (O-22d). The organizer uploads them from
-- the frontend; the classifier compares every new photo against the event's active markers.
CREATE TABLE photo_markers (
  "id"          varchar PRIMARY KEY,
  "eventId"     varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "label"       varchar(100) NOT NULL,   -- e.g. 'NO PHOTO sticker'
  "storageKey"  varchar NOT NULL,        -- reference image in the file volume
  "contentType" varchar NOT NULL,
  "sizeBytes"   int NOT NULL CHECK ("sizeBytes" > 0),
  "active"      boolean NOT NULL DEFAULT true,
  "uploadedBy"  varchar NOT NULL,        -- organizer / admin id
  "createdAt"   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX photo_markers_event_idx ON photo_markers ("eventId") WHERE "active";

CREATE TABLE photos (
  "id"               varchar PRIMARY KEY,
  "eventId"          varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "sessionId"        varchar REFERENCES sessions("id") ON DELETE SET NULL,
  "uploaderId"       varchar NOT NULL,
  "uploaderName"     varchar NOT NULL,
  "caption"          varchar(200),
  "contentType"      varchar NOT NULL,
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  -- new
  "source"           photo_source NOT NULL DEFAULT 'upload',
  "importId"         varchar REFERENCES photo_imports("id") ON DELETE SET NULL,
  "externalId"       varchar,
  "storageKey"       varchar,      -- relative path in the backend's file volume; NULL once deleted
  "fileDeletedAt"    timestamptz,
  "status"           photo_status NOT NULL DEFAULT 'published',
  "markerDetected"   boolean,
  "markerConfidence" numeric(4,3) CHECK ("markerConfidence" BETWEEN 0 AND 1),
  "markerId"         varchar REFERENCES photo_markers("id") ON DELETE SET NULL, -- marker that matched
  "reviewedBy"       varchar,
  "reviewedAt"       timestamptz,
  UNIQUE ("eventId", "externalId")
);
CREATE INDEX photos_event_status_idx ON photos ("eventId", "status");

CREATE TABLE materials (
  "id"            varchar PRIMARY KEY,
  "eventId"       varchar NOT NULL REFERENCES events("id") ON DELETE CASCADE,
  "sessionId"     varchar REFERENCES sessions("id") ON DELETE SET NULL,
  "kind"          material_kind NOT NULL DEFAULT 'slides',
  "title"         varchar NOT NULL,
  "description"   text,
  "fileName"      varchar NOT NULL,
  "storageKey"    varchar NOT NULL,
  "contentType"   varchar NOT NULL,
  "sizeBytes"     int NOT NULL CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 52428800), -- 50 MB
  "uploaderId"    varchar NOT NULL,
  "createdAt"     timestamptz NOT NULL DEFAULT now(),
  -- cache of the slide text, filled the first time the AI reads the file;
  -- AI summaries are NOT stored, they are generated in the chat reply on request
  "extractedText" text
);
CREATE INDEX materials_event_session_idx ON materials ("eventId", "sessionId");

CREATE TABLE feedback (
  "id"         varchar PRIMARY KEY,
  "sessionId"  varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "attendeeId" varchar NOT NULL REFERENCES attendees("id") ON DELETE CASCADE,
  "rating"     int NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
  "comment"    varchar(1000),
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("sessionId", "attendeeId")
);

-------------------------------------------------------------------------------
-- Notifications & e-mail authentication runtime tables
-------------------------------------------------------------------------------
CREATE TABLE notifications (
  "id"          varchar PRIMARY KEY,
  "attendeeId"  varchar NOT NULL REFERENCES attendees("id") ON DELETE CASCADE,
  "type"        notification_type NOT NULL,
  "sessionId"   varchar NOT NULL REFERENCES sessions("id") ON DELETE CASCADE,
  "createdAt"   timestamptz NOT NULL DEFAULT now(),
  "dismissedAt" timestamptz
);
CREATE INDEX notifications_attendee_idx ON notifications ("attendeeId", "createdAt" DESC);

CREATE TABLE magic_links (
  "hash"      varchar PRIMARY KEY,
  "kind"      auth_identity_kind NOT NULL,
  "id"        varchar NOT NULL,
  "next"      varchar NOT NULL,
  "expiresAt" bigint NOT NULL,
  "used"      boolean NOT NULL DEFAULT false
);
CREATE INDEX magic_links_expires_idx ON magic_links ("expiresAt");

CREATE TABLE auth_sessions (
  "hash"      varchar PRIMARY KEY,
  "kind"      auth_identity_kind NOT NULL,
  "id"        varchar NOT NULL,
  "expiresAt" bigint NOT NULL
);
CREATE INDEX auth_sessions_expires_idx ON auth_sessions ("expiresAt");

CREATE TABLE auth_mail_admissions (
  "id"        bigserial PRIMARY KEY,
  "emailHash" varchar NOT NULL,
  "createdAt" bigint NOT NULL
);
CREATE INDEX auth_mail_admissions_created_idx ON auth_mail_admissions ("createdAt");
CREATE INDEX auth_mail_admissions_email_idx ON auth_mail_admissions ("emailHash", "createdAt");
