import { Hono } from "hono";
import { AnnouncementInput, PhotoMetaInput, getNowNext, type EventFeedbackResponse } from "@hacktel/shared";
import { checkPhoto } from "../ai/photo-check";
import { data } from "../data";
import { HttpError, eventOr404, getNow, parseJson, requireOrganizer } from "../lib/http";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // Graph simple upload limit — the client resizes first
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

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
  // Stamp with the (demo) clock so a post at 10:40 on the event day is the newest one and shows as the banner.
  const createdAt = getNow(c).now.toISOString();
  const announcement = await data.createAnnouncement({ eventId: event.id, author: me.name, ...body, createdAt });
  // Phase 3: also post to the Teams channel via a Workflows webhook (TEAMS_WORKFLOW_URL).
  return c.json({ announcement }, 201);
});

events.get("/:slug/photos", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  // Only published photos are public; flagged / unchecked ones are in the organizer's review queue (#89).
  const photos = (await data.listPhotos(event.id)).filter((p) => !p.status || p.status === "published");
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
    // With the event's photo control on, nothing is public before the sticker check (#89).
    ...(event.photoCheckEnabled && { status: "pending_check" as const, source: "upload" as const }),
  });
  if (!event.photoCheckEnabled) return c.json({ photo: { ...photo, url: `/api/photos/${photo.id}` } }, 201);
  const outcome = await checkPhoto(photo);
  const checked = (await data.listPhotos(event.id)).find((p) => p.id === photo.id) ?? photo;
  return c.json({ photo: { ...checked, url: `/api/photos/${photo.id}` }, check: outcome }, 201);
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
