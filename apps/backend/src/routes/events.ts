import { Hono } from "hono";
import {
  AnnouncementInput,
  AnnouncementUpdateInput,
  PhotoMetaInput,
  getNowNext,
  type EventFeedbackResponse,
} from "@hacktel/shared";
import { data } from "../data";
import { HttpError, eventOr404, getNow, parseJson, requireOrganizer } from "../lib/http";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // Graph simple upload limit — the client resizes first
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A scheduled announcement without a valid ISO time would never show up. */
function assertPublishAt(status: string, publishAt: string | undefined) {
  if (status !== "scheduled") return;
  if (!publishAt) throw new HttpError(422, "Scheduled announcements need publishAt");
  if (Number.isNaN(Date.parse(publishAt))) throw new HttpError(422, "publishAt must be an ISO date-time");
}

export const events = new Hono();

events.get("/", async (c) => c.json({ events: await data.listEvents() }));

events.get("/:slug", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const [rooms, tracks, speakers] = await Promise.all([
    data.listRooms(event.id),
    data.listTracks(event.id),
    data.listSpeakers(event.id),
  ]);
  return c.json({ event, rooms, tracks, speakers });
});

events.get("/:slug/sessions", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  return c.json({ sessions: await data.listSessions(event.id) });
});

/** What's running now and what starts next. Respects the demo clock. */
events.get("/:slug/now", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const { now } = getNow(c);
  const sessions = await data.listSessions(event.id);
  return c.json({ now: now.toISOString(), ...getNowNext(sessions, now) });
});

events.get("/:slug/announcements", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  // Attendees only see published ones whose time has come (demo clock aware).
  const { now } = getNow(c);
  return c.json({ announcements: await data.listAnnouncements(event.id, now.toISOString()) });
});

/** Organizer view: drafts, scheduled and pinned ones included. */
events.get("/:slug/announcements/all", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  return c.json({ announcements: await data.listAllAnnouncements(event.id) });
  // Posts are stamped with the poster's (demo) clock. With the demo clock on, show the feed as of
  // that moment, so a post made at "Day after" does not pin the banner when the clock is back at 10:40.
  // Real time shows everything (also the seeded posts dated on the event day).
  const { now, overridden } = getNow(c);
  let announcements = await data.listAnnouncements(event.id);
  if (overridden) announcements = announcements.filter((a) => Date.parse(a.createdAt) <= now.getTime());
  return c.json({ announcements });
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
  return c.json({ announcement });
});

events.delete("/:slug/announcements/:id", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  if (!(await data.deleteAnnouncement(c.req.param("id"), event.id))) throw new HttpError(404, "Announcement not found");
  return c.json({ ok: true });
});

events.get("/:slug/photos", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const photos = await data.listPhotos(event.id);
  return c.json({ photos: photos.map((p) => ({ ...p, url: `/api/photos/${p.id}` })) });
});

/** Only organizers add photos; attendees just browse the gallery. */
events.post("/:slug/photos", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  if (me.eventId !== event.id) throw new HttpError(403, "Organizers only");
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Missing file");
  if (!PHOTO_TYPES.includes(file.type)) throw new HttpError(400, "Only JPEG, PNG or WebP images");
  if (file.size > MAX_PHOTO_BYTES) throw new HttpError(413, "Image too large (max 4 MB)");

  const meta = PhotoMetaInput.safeParse({
    caption: form?.get("caption") || undefined,
    sessionId: form?.get("sessionId") || undefined,
  });
  if (!meta.success) throw new HttpError(422, "Validation failed", meta.error.issues);

  const photo = await data.addPhoto({
    eventId: event.id,
    uploader: me,
    contentType: file.type,
    data: Buffer.from(await file.arrayBuffer()),
    ...meta.data,
    createdAt: getNow(c).now.toISOString(),
  });
  return c.json({ photo: { ...photo, url: `/api/photos/${photo.id}` } }, 201);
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
