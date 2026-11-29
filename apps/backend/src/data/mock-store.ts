import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { CheckInResult, DataAdapter, NewMaterial, NewPhoto, PhotoPatch, PhotoVariant, RegisterResult, SessionWithStats, StoredMagicLink, StoredAuthSession, AuthMailLimits } from "./adapter";
import { createSeed, type DbState, type StoredQuestion } from "./seed";
import { createSeedMaterials } from "./seed-materials";
import { readSeedFile } from "./seed-photos";
import { WEBP, toWebpThumb } from "../lib/images";
import type {
  Admin,
  Announcement,
  Attendee,
  AttendeeRole,
  EventConfig,
  Material,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
} from "@hacktel/shared";
import type { NotificationDto } from "@hacktel/shared";
import type { Photo, PhotoImport, PhotoMarker } from "@hacktel/shared";

const id = (prefix: string) => `${prefix}-${randomBytes(6).toString("hex")}`;
const overlaps = (a: Session, b: Session) => a.start < b.end && b.start < a.end;
/** Files (photos, later materials) live under <dataDir>/files/<storageKey>, as in docs/DATABASE.md. */
const FILES_DIR = "files";
const EXTENSIONS: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
/** photos/ev/ph-1.jpg → photos/ev/ph-1.thumb.webp */
const thumbKey = (storageKey: string) => `${storageKey.replace(/\.[^./]+$/, "")}.thumb.webp`;

function toQuestion({ voterIds, ...question }: StoredQuestion) {
  return { ...question, votes: voterIds.length };
}

/**
 * In-memory store seeded with demo data and persisted to a JSON file so data
 * survives dev-server restarts. Photo files (WebP + a WebP thumbnail) are stored
 * next to it in files/photos/<eventId>/, metadata keeps the relative storageKey.
 *
 * On Vercel the filesystem is read-only except /tmp and each serverless
 * instance has its own memory, so data there is best-effort — fine for a demo,
 * GraphStore (SharePoint) is the real persistence.
 */
export class MockStore implements DataAdapter {
  private db: DbState & {
    magicLinks?: StoredMagicLink[];
    authSessions?: StoredAuthSession[];
    /* #89, optional so older db.json files stay valid */
    photoMarkers?: PhotoMarker[];
    photoImports?: PhotoImport[];
  };
  private dir: string;
  private file: string;
  private persistable = true;
  /** Bytes by storageKey. Unbounded, which is fine for a demo gallery; also covers read-only filesystems. */
  private photoBlobs = new Map<string, Buffer>();
  /** Thumbnails being generated, so parallel first requests share one sharp run. */
  private thumbJobs = new Map<string, Promise<Buffer | undefined>>();

  private authMailWindow?: { count: number; emails: Map<string, number> };

  constructor(dataDir: string) {
    this.dir = dataDir;
    this.file = path.join(dataDir, "db.json");
    this.db = this.load();
  }

  private load(): DbState {
    try {
      if (fs.existsSync(this.file)) {
        const stored = JSON.parse(fs.readFileSync(this.file, "utf8")) as Omit<
          DbState,
          "questions" | "admins" | "notifications" | "materials"
        > &
          Partial<Pick<DbState, "questions" | "admins" | "notifications" | "materials">>;
        // db.json files from before admins existed get the seeded demo admin.
        return {
          ...stored,
          questions: stored.questions ?? [],
          admins: stored.admins ?? createSeed().admins,
          notifications: stored.notifications ?? [],
          materials: stored.materials ?? createSeedMaterials(stored.events[0]?.id ?? "", "a-1"),
        };
      }
    } catch (e) {
      console.warn("[MockStore] could not read db.json, reseeding", e);
    }
    const seed = createSeed();
    this.db = seed;
    this.hydrateSeedFiles();
    this.save();
    return seed;
  }

  /** Copies the seeded files into the data volume (db/seed/files → <dataDir>/files). */
  private hydrateSeedFiles() {
    if (!this.persistable) return;
    const keys = [...this.db.photos.map((p) => p.storageKey), ...this.db.materials.map((m) => m.storageKey)];
    for (const storageKey of keys) {
      if (!storageKey) continue;
      const target = this.filePath(storageKey);
      if (fs.existsSync(target)) continue;
      const buf = readSeedFile(storageKey);
      if (!buf) continue;
      this.writeFile(storageKey, buf);
    }
  }

  private filePath(storageKey: string) {
    return path.join(this.dir, FILES_DIR, storageKey);
  }

  /** Best effort: on a read-only filesystem the bytes stay in memory only. */
  private writeFile(storageKey: string, buf: Buffer) {
    try {
      const target = this.filePath(storageKey);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
    } catch {
      /* in-memory only */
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
    }
    if (buf) this.photoBlobs.set(storageKey, buf);
    return buf;
  }

  private save() {
    if (!this.persistable) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.db));
    } catch (e) {
      this.persistable = false;
      console.warn("[MockStore] persistence disabled (read-only filesystem?)", e);
    }
  }

  /** Dev helper: wipe everything back to the seed. */
  reset() {
    this.photoBlobs.clear();
    // files/ holds uploads and thumbnails; photos/ is the flat layout from before files/.
    for (const dir of [FILES_DIR, "photos"]) {
      try {
        fs.rmSync(path.join(this.dir, dir), { recursive: true, force: true });
      } catch {
        /* ignore cleanup errors on read-only fs */
      }
    }
    this.db = createSeed();
    this.hydrateSeedFiles();
    this.save();
  }

  /* ---------- helpers ---------- */

  private roomOrder(roomId: string) {
    return this.db.rooms.findIndex((r) => r.id === roomId);
  }

  private withStats(session: Session): SessionWithStats {
    const regs = this.db.registrations.filter((r) => r.sessionId === session.id);
    const room = this.db.rooms.find((r) => r.id === session.roomId);
    return {
      ...session,
      stats: {
        going: regs.filter((r) => r.status === "going" || r.status === "checked_in").length,
        waitlist: regs.filter((r) => r.status === "waitlist").length,
        checkedIn: regs.filter((r) => r.status === "checked_in").length,
        capacity: session.capacity ?? room?.capacity ?? 0,
      },
    };
  }

  /* ---------- Event structure ---------- */

  async getEvent(slug: string) {
    return this.db.events.find((e) => e.slug === slug) ?? null;
  }
  async listEvents() {
    return this.db.events;
  }
  async listRooms(eventId: string) {
    return this.db.rooms.filter((r) => r.eventId === eventId);
  }
  async listTracks(eventId: string) {
    return this.db.tracks.filter((t) => t.eventId === eventId);
  }
  async listSpeakers(eventId: string) {
    return this.db.speakers.filter((s) => s.eventId === eventId);
  }
  async listSessions(eventId: string) {
    return this.db.sessions
      .filter((s) => s.eventId === eventId)
      .sort((a, b) => a.start.localeCompare(b.start) || this.roomOrder(a.roomId) - this.roomOrder(b.roomId))
      .map((s) => this.withStats(s));
  }
  async getSession(sessionId: string) {
    const s = this.db.sessions.find((x) => x.id === sessionId);
    return s ? this.withStats(s) : null;
  }

  /* ---------- Attendees ---------- */

  async getAttendeeById(attendeeId: string) {
    const idLower = attendeeId.toLowerCase();
    return this.db.attendees.find((a) => a.id.toLowerCase() === idLower) ?? null;
  }
  async getAttendeeByEmail(eventId: string, email: string) {
    const e = email.toLowerCase();
    return this.db.attendees.find((a) => a.eventId === eventId && a.email.toLowerCase() === e) ?? null;
  }
  async getAttendeeByToken(token: string) {
    return this.db.attendees.find((a) => a.token === token) ?? null;
  }
  async getAttendeeByCalendarToken(token: string) {
    return (
      this.db.attendees.find((a) => (a.calendarToken ? a.calendarToken === token : a.token === token)) ?? null
    );
  }
  async rotateCalendarToken(attendeeId: string) {
    const attendee = this.db.attendees.find((a) => a.id === attendeeId);
    if (!attendee) return null;
    attendee.calendarToken = randomBytes(24).toString("hex");
    this.save();
    return attendee.calendarToken;
  }

  /* ---------- Event materials (#125) ---------- */

  async listMaterials(eventId: string) {
    return this.db.materials
      .filter((m) => m.eventId === eventId)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  }

  async getMaterial(materialId: string) {
    return this.db.materials.find((m) => m.id === materialId) ?? null;
  }

  async addMaterial(input: NewMaterial) {
    const materialId = id("mat");
    const storageKey = `materials/${input.eventId}/${materialId}.${EXTENSIONS[input.contentType] ?? "bin"}`;
    const material: Material = {
      id: materialId,
      eventId: input.eventId,
      sessionId: input.sessionId,
      kind: input.kind,
      title: input.title,
      description: input.description,
      fileName: input.fileName,
      storageKey,
      contentType: input.contentType,
      sizeBytes: input.data.byteLength,
      uploaderId: input.uploader.id,
      createdAt: input.createdAt ?? new Date().toISOString(),
    };
    this.photoBlobs.set(storageKey, input.data);
    this.writeFile(storageKey, input.data);
    this.db.materials.push(material);
    this.save();
    return material;
  }

  async getMaterialFile(materialId: string) {
    const material = this.db.materials.find((m) => m.id === materialId);
    if (!material) return null;
    const data = this.readFile(material.storageKey);
    if (!data) return null;
    return { material, data };
  }

  async deleteMaterial(materialId: string, eventId: string) {
    const material = this.db.materials.find((m) => m.id === materialId && m.eventId === eventId);
    if (!material) return false;
    this.db.materials = this.db.materials.filter((m) => m !== material);
    this.photoBlobs.delete(material.storageKey);
    try {
      fs.unlinkSync(this.filePath(material.storageKey));
    } catch {
      /* in-memory only or never written */
    }
    this.save();
    return true;
  }
  async createAttendee(input: Omit<Attendee, "id" | "token">) {
    const attendee: Attendee = {
      ...input,
      id: id("a"),
      token: randomBytes(16).toString("hex"),
      calendarToken: input.calendarToken ?? randomBytes(24).toString("hex"),
    };
    this.db.attendees.push(attendee);
    this.save();
    return attendee;
  }

  /* ---------- Personal agenda ---------- */

  async listRegistrations(attendeeId: string) {
    return this.db.registrations.filter((r) => r.attendeeId === attendeeId);
  }

  async register(attendeeId: string, sessionId: string): Promise<RegisterResult> {
    const session = this.db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, reason: "not_found" };
    if (session.plenary) return { ok: false, reason: "plenary" };

    const mine = this.db.registrations.filter((r) => r.attendeeId === attendeeId);
    const conflicts = mine
      .filter((r) => r.sessionId !== sessionId)
      .map((r) => this.db.sessions.find((s) => s.id === r.sessionId)!)
      .filter((s) => s && overlaps(s, session));

    const existing = mine.find((r) => r.sessionId === sessionId);
    if (existing) return { ok: true, registration: existing, conflicts };

    const { stats } = this.withStats(session);
    const registration: Registration = {
      id: id("reg"),
      attendeeId,
      sessionId,
      status: stats.going < stats.capacity ? "going" : "waitlist",
      createdAt: new Date().toISOString(),
    };
    this.db.registrations.push(registration);
    this.save();
    return { ok: true, registration, conflicts };
  }

  async unregister(attendeeId: string, sessionId: string) {
    const before = this.db.registrations.length;
    const removed = this.db.registrations.find((r) => r.attendeeId === attendeeId && r.sessionId === sessionId);
    this.db.registrations = this.db.registrations.filter((r) => r !== removed);
    // Free seat → promote from waitlist (FIFO) only when going is strictly below capacity.
    if (removed && removed.status !== "waitlist") {
      const session = this.db.sessions.find((s) => s.id === sessionId);
      if (session) this.fillFromWaitlist(session);
    }
    if (this.db.registrations.length !== before) this.save();
  }

  async checkIn(attendeeId: string, sessionId: string): Promise<CheckInResult> {
    const session = this.db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, reason: "not_found" };
    let reg = this.db.registrations.find((r) => r.attendeeId === attendeeId && r.sessionId === sessionId);
    if (reg?.status === "checked_in") return { ok: true, registration: reg };
    // A walk-in or a waitlisted attendee takes a seat, so they only get in while one is free.
    if (!session.plenary && reg?.status !== "going") {
      const { stats } = this.withStats(session);
      if (stats.going >= stats.capacity) return { ok: false, reason: reg ? "waitlist" : "full" };
    }
    if (!reg) {
      reg = { id: id("reg"), attendeeId, sessionId, status: "checked_in", createdAt: new Date().toISOString() };
      this.db.registrations.push(reg);
    } else {
      reg.status = "checked_in";
    }
    this.save();
    return { ok: true, registration: reg };
  }

  /* ---------- Live ---------- */

  async listAnnouncements(eventId: string, nowIso?: string) {
    const now = Date.parse(nowIso ?? new Date().toISOString());
    return this.db.announcements
      .filter((a) => a.eventId === eventId)
      // Drafts and not-yet-due scheduled ones stay hidden from attendees.
      .filter((a) => (a.status ?? "published") !== "draft" && (!a.publishAt || Date.parse(a.publishAt) <= now))
      .sort(
        (a, b) =>
          Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
          Date.parse(b.publishAt ?? b.createdAt) - Date.parse(a.publishAt ?? a.createdAt),
      );
  }

  /** Organizer view: drafts and future announcements included. */
  async listAllAnnouncements(eventId: string) {
    return this.db.announcements
      .filter((a) => a.eventId === eventId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  async createAnnouncement(input: Parameters<DataAdapter["createAnnouncement"]>[0]) {
    const publishAt = (input.status ?? "published") === "published" ? undefined : input.publishAt;
    const a = { ...input, publishAt, id: id("an"), createdAt: input.createdAt ?? new Date().toISOString() };
    this.db.announcements.push(a);
    this.save();
    return a;
  }

  async updateAnnouncement(announcementId: string, eventId: string, patch: Partial<Omit<Announcement, "id" | "eventId" | "createdAt" | "author">>) {
    const a = this.db.announcements.find((x) => x.id === announcementId && x.eventId === eventId);
    if (!a) return null;
    Object.assign(a, patch);
    if (a.status === "published") a.publishAt = undefined;
    this.save();
    return a;
  }

  async deleteAnnouncement(announcementId: string, eventId: string) {
    const before = this.db.announcements.length;
    this.db.announcements = this.db.announcements.filter((x) => !(x.id === announcementId && x.eventId === eventId));
    if (this.db.announcements.length === before) return false;
    this.save();
    return true;
  }

  async listQuestions(sessionId: string, attendeeId?: string) {
    return this.db.questions
      .filter((question) => question.sessionId === sessionId)
      .map((question) => ({
        ...toQuestion(question),
        voted: attendeeId !== undefined && question.voterIds.includes(attendeeId),
      }))
      .sort((a, b) => b.votes - a.votes || a.createdAt.localeCompare(b.createdAt));
  }

  async addQuestion(input: Parameters<DataAdapter["addQuestion"]>[0]) {
    const question: StoredQuestion = {
      ...input,
      id: id("q"),
      answered: false,
      createdAt: new Date().toISOString(),
      voterIds: [],
    };
    this.db.questions.push(question);
    this.save();
    return toQuestion(question);
  }

  async voteQuestion(sessionId: string, questionId: string, attendeeId: string) {
    const question = this.findQuestion(sessionId, questionId);
    if (!question) return null;
    if (!question.voterIds.includes(attendeeId)) {
      question.voterIds.push(attendeeId);
      this.save();
    }
    return toQuestion(question);
  }

  async setQuestionAnswered(sessionId: string, questionId: string, answered: boolean) {
    const question = this.findQuestion(sessionId, questionId);
    if (!question) return null;
    question.answered = answered;
    this.save();
    return toQuestion(question);
  }

  private findQuestion(sessionId: string, questionId: string) {
    return this.db.questions.find((question) => question.sessionId === sessionId && question.id === questionId);
  }

  /* ---------- After ---------- */

  async listPhotos(eventId: string) {
    return this.db.photos
      .filter((p) => p.eventId === eventId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async addPhoto(input: NewPhoto) {
    const photoId = id("ph");
    const storageKey = `photos/${input.eventId}/${photoId}.${EXTENSIONS[input.contentType] ?? "bin"}`;
    const photo = {
      id: photoId,
      eventId: input.eventId,
      sessionId: input.sessionId,
      uploaderId: input.uploader.id,
      uploaderName: input.uploader.name,
      caption: input.caption,
      contentType: input.contentType,
      createdAt: input.createdAt ?? new Date().toISOString(),
      storageKey,
      ...(input.status && { status: input.status }),
      ...(input.source && { source: input.source }),
      ...(input.importId && { importId: input.importId }),
      ...(input.externalId && { externalId: input.externalId }),
    };
    this.photoBlobs.set(storageKey, input.data);
    this.writeFile(storageKey, input.data);
    this.db.photos.push(photo);
    this.save();
    return photo;
  }

  async getPhotoFile(photoId: string, variant: PhotoVariant = "full") {
    const photo = this.db.photos.find((p) => p.id === photoId);
    if (!photo || photo.status === "expired" || photo.status === "discarded" || photo.fileDeletedAt) return null;
    // Photos uploaded before storageKey existed sit flat in photos/<id>.
    const key = photo.storageKey ?? `../photos/${photo.id}`;
    const full = this.readFile(key);
    if (!full) return null;
    if (variant === "full") return { photo, data: full, contentType: photo.contentType };

    // Thumbnails are made on first request and kept next to the photo.
    const tKey = thumbKey(key);
    const thumb = this.readFile(tKey) ?? (await this.makeThumb(photo.id, tKey, full));
    if (!thumb) return { photo, data: full, contentType: photo.contentType };
    return { photo, data: thumb, contentType: WEBP };
  }

  private makeThumb(photoId: string, tKey: string, full: Buffer) {
    let job = this.thumbJobs.get(tKey);
    if (!job) {
      job = toWebpThumb(full)
        .then((thumb) => {
          // Deleted while sharp was running: do not leave an orphan thumbnail behind.
          if (!this.db.photos.some((p) => p.id === photoId)) return undefined;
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

  async deletePhoto(photoId: string, eventId: string) {
    const photo = this.db.photos.find((p) => p.id === photoId && p.eventId === eventId);
    if (!photo) return false;
    this.db.photos = this.db.photos.filter((p) => p !== photo);
    const key = photo.storageKey ?? `../photos/${photo.id}`;
    for (const k of [key, thumbKey(key)]) {
      this.photoBlobs.delete(k);
      try {
        fs.unlinkSync(this.filePath(k));
      } catch {
        /* in-memory only or never written */
      }
    }
    this.save();
    return true;
  }

  async addFeedback(input: Parameters<DataAdapter["addFeedback"]>[0]) {
    // One feedback per attendee per session: replace previous
    this.db.feedback = this.db.feedback.filter(
      (f) => !(f.sessionId === input.sessionId && f.attendeeId === input.attendeeId),
    );
    const f = { ...input, id: id("fb"), createdAt: new Date().toISOString() };
    this.db.feedback.push(f);
    this.save();
    return f;
  }

  async listFeedback(sessionId: string) {
    return this.db.feedback.filter((f) => f.sessionId === sessionId);
  }

  async listEventFeedback(eventId: string) {
    const sessionIds = new Set(this.db.sessions.filter((s) => s.eventId === eventId).map((s) => s.id));
    return this.db.feedback.filter((f) => sessionIds.has(f.sessionId));
  }

  /* ---------- Platform admin ---------- */

  async listAdmins() {
    return [...this.db.admins].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async getAdminByEmail(email: string) {
    const e = email.toLowerCase();
    return this.db.admins.find((a) => a.email.toLowerCase() === e) ?? null;
  }
  async getAdminByToken(token: string) {
    return this.db.admins.find((a) => a.token === token) ?? null;
  }
  async createAdmin(input: Pick<Admin, "email" | "name">) {
    const admin: Admin = {
      ...input,
      email: input.email.toLowerCase(),
      id: id("adm"),
      token: randomBytes(16).toString("hex"),
      createdAt: new Date().toISOString(),
    };
    this.db.admins.push(admin);
    this.save();
    return admin;
  }
  async deleteAdmin(adminId: string) {
    const before = this.db.admins.length;
    this.db.admins = this.db.admins.filter((a) => a.id !== adminId);
    if (this.db.admins.length === before) return false;
    this.save();
    return true;
  }

  async createEvent(input: Omit<EventConfig, "id">) {
    const event: EventConfig = { ...input, id: id("ev") };
    this.db.events.push(event);
    this.save();
    return event;
  }
  async updateEvent(eventId: string, patch: Partial<Omit<EventConfig, "id" | "slug">>) {
    const i = this.db.events.findIndex((e) => e.id === eventId);
    if (i === -1) return null;
    this.db.events[i] = { ...this.db.events[i], ...patch, id: this.db.events[i].id, slug: this.db.events[i].slug };
    this.save();
    return this.db.events[i];
  }

  async listAttendees(eventId: string) {
    return this.db.attendees.filter((a) => a.eventId === eventId);
  }
  async setAttendeeRole(attendeeId: string, role: AttendeeRole) {
    const attendee = this.db.attendees.find((a) => a.id === attendeeId);
    if (!attendee) return null;
    attendee.role = role;
    this.save();
    return attendee;
  }

  /* ---------- Program editor ---------- */

  /** Moves waitlisted people to "going" (first come, first served) while seats are free. */
  private fillFromWaitlist(session: Session) {
    const { capacity } = this.withStats(session).stats;
    let { going } = this.withStats(session).stats;
    const waiting = this.db.registrations
      .filter((r) => r.sessionId === session.id && r.status === "waitlist")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    let changed = false;
    for (const r of waiting) {
      if (going >= capacity) break;
      this.promote(r);
      going++;
      changed = true;
    }
    if (changed) this.save();
  }

  /** Replaces the editable fields of an item in `list`, keeping id and eventId. */
  private replaceIn<T extends { id: string; eventId: string }>(list: T[], itemId: string, input: Omit<T, "id" | "eventId">) {
    const i = list.findIndex((x) => x.id === itemId);
    if (i === -1) return null;
    list[i] = { ...input, id: list[i].id, eventId: list[i].eventId } as T;
    this.save();
    return list[i];
  }

  private removeFrom<K extends "rooms" | "tracks" | "speakers">(key: K, itemId: string) {
    const list = this.db[key] as { id: string }[];
    const i = list.findIndex((x) => x.id === itemId);
    if (i === -1) return false;
    list.splice(i, 1);
    this.save();
    return true;
  }

  async createRoom(input: Omit<Room, "id">) {
    const room: Room = { ...input, id: id("r") };
    this.db.rooms.push(room);
    this.save();
    return room;
  }
  async updateRoom(roomId: string, input: Omit<Room, "id" | "eventId">) {
    const room = this.replaceIn(this.db.rooms, roomId, input);
    // A bigger room frees seats in sessions that use its capacity.
    if (room) this.db.sessions.filter((s) => s.roomId === roomId).forEach((s) => this.fillFromWaitlist(s));
    return room;
  }
  async deleteRoom(roomId: string) {
    return this.removeFrom("rooms", roomId);
  }

  async createTrack(input: Omit<Track, "id">) {
    const track: Track = { ...input, id: id("tr") };
    this.db.tracks.push(track);
    this.save();
    return track;
  }
  async updateTrack(trackId: string, input: Omit<Track, "id" | "eventId">) {
    return this.replaceIn(this.db.tracks, trackId, input);
  }
  async deleteTrack(trackId: string) {
    return this.removeFrom("tracks", trackId);
  }

  async createSpeaker(input: Omit<Speaker, "id">) {
    const speaker: Speaker = { ...input, id: id("sp") };
    this.db.speakers.push(speaker);
    this.save();
    return speaker;
  }
  async updateSpeaker(speakerId: string, input: Omit<Speaker, "id" | "eventId">) {
    return this.replaceIn(this.db.speakers, speakerId, input);
  }
  async deleteSpeaker(speakerId: string) {
    return this.removeFrom("speakers", speakerId);
  }

  async createSession(input: Omit<Session, "id">) {
    const session: Session = { ...input, id: id("s") };
    this.db.sessions.push(session);
    this.save();
    return this.withStats(session);
  }
  async updateSession(sessionId: string, input: Omit<Session, "id" | "eventId">) {
    const session = this.replaceIn(this.db.sessions, sessionId, input);
    if (!session) return null;
    this.fillFromWaitlist(session);
    return this.withStats(session);
  }
  async deleteSession(sessionId: string) {
    const before = this.db.sessions.length;
    this.db.sessions = this.db.sessions.filter((s) => s.id !== sessionId);
    if (this.db.sessions.length === before) return false;
    this.db.registrations = this.db.registrations.filter((r) => r.sessionId !== sessionId);
    this.db.questions = this.db.questions.filter((q) => q.sessionId !== sessionId);
    this.db.feedback = this.db.feedback.filter((f) => f.sessionId !== sessionId);
    this.db.photos = this.db.photos.map((p) => (p.sessionId === sessionId ? { ...p, sessionId: undefined } : p));
    this.save();
    return true;
  }

  /* ---------- Personal notifications ---------- */

  /** Waitlist → going, and tell the attendee that a seat opened up for them. */
  private promote(reg: Registration) {
    reg.status = "going";
    const pending = this.db.notifications.some(
      (n) => n.attendeeId === reg.attendeeId && n.sessionId === reg.sessionId && !n.dismissedAt,
    );
    if (pending) return;
    this.db.notifications.push({
      id: id("nt"),
      attendeeId: reg.attendeeId,
      type: "waitlist_promoted",
      sessionId: reg.sessionId,
      createdAt: new Date().toISOString(),
    });
  }

  async listNotifications(attendeeId: string): Promise<NotificationDto[]> {
    const result: NotificationDto[] = [];
    for (const n of this.db.notifications) {
      if (n.attendeeId !== attendeeId || n.dismissedAt) continue;
      // Only while it is still true: the session exists and the seat is still theirs.
      const session = this.db.sessions.find((s) => s.id === n.sessionId);
      const reg = this.db.registrations.find((r) => r.attendeeId === attendeeId && r.sessionId === n.sessionId);
      if (!session || !reg || reg.status === "waitlist") continue;
      result.push({ ...n, session: { id: session.id, title: session.title, start: session.start, end: session.end } });
    }
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async dismissNotification(attendeeId: string, notificationId: string) {
    const n = this.db.notifications.find((x) => x.id === notificationId && x.attendeeId === attendeeId);
    if (!n) return false;
    if (!n.dismissedAt) {
      n.dismissedAt = new Date().toISOString();
      this.save();
    }
    return true;
  }
  async reserveAuthMail(emailHash: string, limits: AuthMailLimits) {
    if (!this.authMailWindow) {
      const window = { count: 0, emails: new Map<string, number>() };
      this.authMailWindow = window;
      // Infrastructure timer, independent of the caller-controlled demo clock.
      // MockStore is a single-process adapter; shared deployments need shared admission.
      setTimeout(() => {
        if (this.authMailWindow === window) this.authMailWindow = undefined;
      }, limits.windowMs).unref?.();
    }
    const window = this.authMailWindow;
    const used = window.emails.get(emailHash) ?? 0;
    if (window.count >= limits.total || used >= limits.perEmail) return false;
    window.count++;
    window.emails.set(emailHash, used + 1);
    return true;
  }
  async storeMagicLink(link: StoredMagicLink, now: number) {
    this.db.magicLinks = [...(this.db.magicLinks ?? []).filter((l) => l.expiresAt > now), link];
    this.save();
  }
  async consumeMagicLink(hash: string, now: number) {
    // No await between lookup and marking as used: concurrent requests cannot consume it twice.
    const link = this.db.magicLinks?.find((l) => l.hash === hash && !l.used && l.expiresAt > now);
    if (!link) return null;
    link.used = true;
    this.save();
    return link;
  }
  async deleteMagicLink(hash: string) {
    this.db.magicLinks = (this.db.magicLinks ?? []).filter((l) => l.hash !== hash);
    this.save();
  }
  async createAuthSession(session: StoredAuthSession, now: number) {
    this.db.authSessions = [...(this.db.authSessions ?? []).filter((s) => s.expiresAt > now), session];
    this.save();
  }
  async getAuthSession(hash: string, now: number) {
    return this.db.authSessions?.find((s) => s.hash === hash && s.expiresAt > now) ?? null;
  }
  async deleteAuthSession(hash: string) {
    this.db.authSessions = (this.db.authSessions ?? []).filter((s) => s.hash !== hash);
    this.save();
  }

  /* ---------- "NO PHOTO" sticker check (#89) ---------- */

  async listPhotoMarkers(eventId: string) {
    return (this.db.photoMarkers ?? []).filter((m) => m.eventId === eventId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async addPhotoMarker(input: Omit<PhotoMarker, "id" | "createdAt" | "sizeBytes" | "active" | "storageKey"> & { data: Buffer }) {
    const { data, ...meta } = input;
    const markerId = id("pm");
    const marker: PhotoMarker = {
      ...meta,
      id: markerId,
      storageKey: `photo-markers/${meta.eventId}/${markerId}.${EXTENSIONS[meta.contentType] ?? "bin"}`,
      sizeBytes: data.length,
      active: true,
      createdAt: new Date().toISOString(),
    };
    this.photoBlobs.set(marker.storageKey, data);
    this.writeFile(marker.storageKey, data);
    this.db.photoMarkers = [...(this.db.photoMarkers ?? []), marker];
    this.save();
    return marker;
  }
  async updatePhotoMarker(markerId: string, eventId: string, patch: Partial<Pick<PhotoMarker, "active" | "label">>) {
    const m = this.db.photoMarkers?.find((x) => x.id === markerId && x.eventId === eventId);
    if (!m) return null;
    if (patch.active !== undefined) m.active = patch.active;
    if (patch.label !== undefined) m.label = patch.label;
    this.save();
    return m;
  }
  async getPhotoMarkerFile(markerId: string) {
    const marker = this.db.photoMarkers?.find((m) => m.id === markerId);
    if (!marker) return null;
    const data = this.readFile(marker.storageKey);
    if (!data) return null;
    return { marker, data };
  }
  async updatePhoto(photoId: string, patch: PhotoPatch) {
    const photo = this.db.photos.find((p) => p.id === photoId);
    if (!photo) return null;
    for (const [k, v] of Object.entries(patch) as [keyof PhotoPatch, unknown][]) {
      if (v === undefined) delete (photo as Partial<Photo>)[k];
      else (photo as Record<string, unknown>)[k] = v;
    }
    this.save();
    return photo;
  }
  async deletePhotoFile(photoId: string) {
    const photo = this.db.photos.find((p) => p.id === photoId);
    if (!photo) return;
    const key = photo.storageKey ?? `../photos/${photo.id}`;
    for (const k of [key, thumbKey(key)]) {
      this.photoBlobs.delete(k);
      try {
        fs.unlinkSync(this.filePath(k));
      } catch {
        /* already gone, in-memory only or never written */
      }
    }
  }
  async createPhotoImport(input: Omit<PhotoImport, "id">) {
    const imp: PhotoImport = { ...input, id: id("imp") };
    this.db.photoImports = [...(this.db.photoImports ?? []), imp];
    this.save();
    return { ...imp };
  }
  async updatePhotoImport(importId: string, patch: Partial<Omit<PhotoImport, "id" | "eventId">>) {
    const imp = this.db.photoImports?.find((i) => i.id === importId);
    if (!imp) return null;
    Object.assign(imp, patch);
    this.save();
    return { ...imp };
  }
  async getPhotoImport(importId: string) {
    const imp = this.db.photoImports?.find((i) => i.id === importId);
    return imp ? { ...imp } : null;
  }
  async listPhotoImports(eventId: string) {
    return (this.db.photoImports ?? []).filter((i) => i.eventId === eventId).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
}
