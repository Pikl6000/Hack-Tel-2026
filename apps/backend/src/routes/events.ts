import { Hono } from "hono";
import { AnnouncementInput, PhotoMetaInput, getNowNext } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, eventOr404, getNow, parseJson, requireAttendee, requireOrganizer } from "../lib/http";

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
  return c.json({ announcements: await data.listAnnouncements(event.id) });
});

events.post("/:slug/announcements", async (c) => {
  const me = await requireOrganizer(c);
  const event = await eventOr404(c.req.param("slug"));
  const body = await parseJson(c, AnnouncementInput);
  const announcement = await data.createAnnouncement({ eventId: event.id, author: me.name, ...body });
  // Phase 3: also post to the Teams channel via a Workflows webhook (TEAMS_WORKFLOW_URL).
  return c.json({ announcement }, 201);
});

events.get("/:slug/photos", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const photos = await data.listPhotos(event.id);
  return c.json({ photos: photos.map((p) => ({ ...p, url: `/api/photos/${p.id}` })) });
});

events.post("/:slug/photos", async (c) => {
  const me = await requireAttendee(c);
  const event = await eventOr404(c.req.param("slug"));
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
  });
  return c.json({ photo: { ...photo, url: `/api/photos/${photo.id}` } }, 201);
});
