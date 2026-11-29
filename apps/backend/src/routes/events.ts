import { Hono } from "hono";
import {
  AnnouncementInput,
  AnnouncementUpdateInput,
  PhotoMetaInput,
  arePhotosExpired,
  getNowNext,
  photosAvailableUntil,
  type EventFeedbackResponse,
  type PhotosResponse,
} from "@hacktel/shared";
import { checkPhoto, requireStickerPhoto } from "../ai/photo-check";
import { createRateLimiter } from "../ai/rate-limit";
import { data } from "../data";
import { HttpError, canAccessEvent, eventOr404, getNow, parseJson, requireOrganizer, visibleEventOr404 } from "../lib/http";
import { publish } from "../lib/live";
import { expireEventPhotos } from "../lib/photo-retention";
import { WEBP, detectImageType, toWebpPhoto } from "../lib/images";
import type { Photo, PhotoDto } from "@hacktel/shared";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // docs/DATABASE.md; the client downscales first anyway
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Sliding-window limit per uploader to stop spam uploads (#29). */
export const PHOTO_UPLOAD_LIMIT = 20;
export const PHOTO_UPLOAD_WINDOW_MS = 60_000;
let checkPhotoUploadRate = createRateLimiter(
  PHOTO_UPLOAD_LIMIT,
  PHOTO_UPLOAD_WINDOW_MS,
  "Too many photo uploads, please wait a moment",
);
/** Test helper: clears the in-memory upload window between test cases. */
export function resetPhotoUploadRateLimit() {
  checkPhotoUploadRate = createRateLimiter(
    PHOTO_UPLOAD_LIMIT,
    PHOTO_UPLOAD_WINDOW_MS,
    "Too many photo uploads, please wait a moment",
  );
}

const photoDto = (p: Photo): PhotoDto => ({ ...p, url: `/api/photos/${p.id}`, thumbUrl: `/api/photos/${p.id}?size=thumb` });

/** A scheduled announcement without a valid ISO time would never show up. */
function assertPublishAt(status: string, publishAt: string | undefined) {
  if (publishAt !== undefined && Number.isNaN(Date.parse(publishAt))) {
    throw new HttpError(422, "publishAt must be an ISO date-time");
  }
  if (status === "scheduled" && !publishAt) {
    throw new HttpError(422, "Scheduled announcements need publishAt");
  }
}

/** Wake open SSE streams when a scheduled announcement's real-time publishAt arrives. */
function scheduleAnnouncementPublish(eventId: string, status: string | undefined, publishAt: string | undefined) {
  if (status !== "scheduled" || !publishAt) return;
  const delay = Date.parse(publishAt) - Date.now();
  // Guard against past dates and Node's 32-bit timer cap (~24.8 days).
  if (delay > 0 && delay <= 86_400_000) {
    setTimeout(() => publish(eventId, "announcement"), delay).unref?.();
  }
}

export const events = new Hono();

events.get("/", async (c) => {
  const all = await data.listEvents();
  const visible = [];
  for (const event of all) {
    if (await canAccessEvent(c, event)) visible.push(event);
  }
  return c.json({ events: visible });
});

events.get("/:slug", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  const [rooms, tracks, speakers] = await Promise.all([
    data.listRooms(event.id),
    data.listTracks(event.id),
    data.listSpeakers(event.id),
  ]);
  return c.json({ event, rooms, tracks, speakers });
});

events.get("/:slug/sessions", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  return c.json({ sessions: await data.listSessions(event.id) });
});

/** What's running now and what starts next. Respects the demo clock. */
events.get("/:slug/now", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  const { now } = getNow(c);
  const sessions = await data.listSessions(event.id);
  return c.json({ now: now.toISOString(), ...getNowNext(sessions, now) });
});

events.get("/:slug/announcements", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  // Posts are stamped with the poster's (demo) clock. Attendees only see published ones whose
  // scheduled time has come; with the demo clock on, also hide posts created later on the clock
  // so a post made at "Day after" does not pin the banner when the clock is back at 10:40.
  // Real time shows everything published without a future schedule (including seeded event-day posts).
  const { now, overridden } = getNow(c);
  let announcements = await data.listAnnouncements(event.id, now.toISOString());
  if (overridden) {
    announcements = announcements.filter((a) => Date.parse(a.publishAt ?? a.createdAt) <= now.getTime());
  }
  return c.json({ announcements });
});

/** Organizer view: drafts, scheduled and pinned ones included. */
events.get("/:slug/announcements/all", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  return c.json({ announcements: await data.listAllAnnouncements(event.id) });
});

events.post("/:slug/announcements", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  const body = await parseJson(c, AnnouncementInput);
  assertPublishAt(body.status, body.publishAt);
  // Stamp with the (demo) clock so a post at 10:40 on the event day is the newest one and shows as the banner.
  const createdAt = getNow(c).now.toISOString();
  const announcement = await data.createAnnouncement({ eventId: event.id, author: me.name, ...body, createdAt });
  publish(event.id, "announcement");
  scheduleAnnouncementPublish(event.id, announcement.status, announcement.publishAt);
  // Phase 3: also post to the Teams channel via a Workflows webhook (TEAMS_WORKFLOW_URL).
  return c.json({ announcement }, 201);
});

events.put("/:slug/announcements/:id", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  const body = await parseJson(c, AnnouncementUpdateInput);
  const existing = (await data.listAllAnnouncements(event.id)).find((a) => a.id === c.req.param("id"));
  if (!existing) throw new HttpError(404, "Announcement not found");
  assertPublishAt(body.status ?? existing.status, body.publishAt ?? existing.publishAt);
  const announcement = await data.updateAnnouncement(existing.id, event.id, body);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  publish(event.id, "announcement");
  scheduleAnnouncementPublish(event.id, announcement.status, announcement.publishAt);
  return c.json({ announcement });
});

events.delete("/:slug/announcements/:id", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  if (!(await data.deleteAnnouncement(c.req.param("id"), event.id))) throw new HttpError(404, "Announcement not found");
  publish(event.id, "announcement");
  return c.json({ ok: true });
});

events.get("/:slug/photos", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  await expireEventPhotos(event);
  const availableUntil = photosAvailableUntil(event);
  if (arePhotosExpired(event, getNow(c).now)) {
    return c.json({ photos: [], availableUntil, expired: true } satisfies PhotosResponse);
  }
  // Only published photos are public; hidden/flagged/unchecked ones stay out of the public gallery.
  const photos = (await data.listPhotos(event.id)).filter((p) => !p.status || p.status === "published");
  return c.json({ photos: photos.map(photoDto), availableUntil, expired: false } satisfies PhotosResponse);
});

/** Organizer view: published + hidden/flagged/pending photos (excludes discarded/expired). */
events.get("/:slug/photos/all", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  await expireEventPhotos(event);
  const availableUntil = photosAvailableUntil(event);
  if (arePhotosExpired(event, getNow(c).now)) {
    return c.json({ photos: [], availableUntil, expired: true } satisfies PhotosResponse);
  }
  const photos = (await data.listPhotos(event.id)).filter((p) => p.status !== "discarded" && p.status !== "expired");
  return c.json({ photos: photos.map(photoDto), availableUntil, expired: false } satisfies PhotosResponse);
});

/** Only organizers add photos; attendees just browse the gallery. */
events.post("/:slug/photos", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  checkPhotoUploadRate(me.id);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Missing file");
  if (file.type && file.type !== "application/octet-stream" && !PHOTO_TYPES.includes(file.type)) {
    throw new HttpError(400, "Only JPEG, PNG or WebP images");
  }
  if (file.size > MAX_PHOTO_BYTES) throw new HttpError(413, "Image too large (max 10 MB)");

  const meta = PhotoMetaInput.safeParse({
    caption: form?.get("caption") || undefined,
    sessionId: form?.get("sessionId") || undefined,
  });
  if (!meta.success) throw new HttpError(422, "Validation failed", meta.error.issues);
  if (meta.data.sessionId) {
    const session = await data.getSession(meta.data.sessionId);
    if (!session || session.eventId !== event.id) throw new HttpError(404, "Session not found");
  }

  await requireStickerPhoto(event);

  const raw = Buffer.from(await file.arrayBuffer());
  // Verify actual file signature (magic bytes), never trust Content-Type alone (#29).
  if (!detectImageType(raw)) throw new HttpError(400, "Only JPEG, PNG or WebP images");

  // Every photo is stored as WebP; decoding it also proves it is a real image and strips EXIF.
  const image = await toWebpPhoto(raw).catch(() => {
    throw new HttpError(400, "The file is not a valid image");
  });
  const photo = await data.addPhoto({
    eventId: event.id,
    uploader: me,
    contentType: WEBP,
    data: image,
    ...meta.data,
    createdAt: getNow(c).now.toISOString(),
    // With the event's photo control on, nothing is public before the sticker check (#89).
    ...(event.photoCheckEnabled && { status: "pending_check" as const, source: "upload" as const }),
  });
  // Gallery clients refetch (SSE); unpublished photos stay out of the gallery anyway.
  publish(event.id, "photos");
  if (!event.photoCheckEnabled) return c.json({ photo: photoDto(photo) }, 201);
  const outcome = await checkPhoto(photo);
  if (outcome.status === "published") publish(event.id, "photos");
  const checked = (await data.listPhotos(event.id)).find((p) => p.id === photo.id) ?? photo;
  return c.json({ photo: photoDto(checked), check: outcome }, 201);
});

/** Organizer-only aggregated feedback summary for all sessions in an event. */
events.get("/:slug/feedback", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");

  const [eventSessions, allFeedback] = await Promise.all([
    data.listSessions(event.id),
    data.listEventFeedback(event.id),
  ]);

  const bySession = new Map<string, typeof allFeedback>();
  for (const f of allFeedback) {
    const arr = bySession.get(f.sessionId);
    if (arr) arr.push(f);
    else bySession.set(f.sessionId, [f]);
  }

  const sessions = eventSessions.map((s) => {
    const list = bySession.get(s.id) ?? [];
    const average = list.length ? list.reduce((sum, f) => sum + f.rating, 0) / list.length : null;
    const commentCount = list.filter((f) => Boolean(f.comment?.trim())).length;
    return { sessionId: s.id, count: list.length, average, commentCount };
  });

  const totalCount = allFeedback.length;
  const average = totalCount ? allFeedback.reduce((sum, f) => sum + f.rating, 0) / totalCount : null;

  return c.json({ totalCount, average, sessions } satisfies EventFeedbackResponse);
});
