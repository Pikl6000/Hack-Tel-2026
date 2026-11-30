import { Hono, type Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { PhotoModerationInput, arePhotosExpired, type PhotoDto } from "@hacktel/shared";
import { adminsReady, bootstrapAdmins, data } from "../data";
import { resetChatSessions } from "../ai/chat-sessions";
import { resetEventChats } from "../ai/event-chat";
import { resetIndexCache } from "../ai/indexer";
import { resetCheckRuns } from "../ai/photo-check";
import { ADMIN_COOKIE, CLOCK_COOKIE, HttpError, SESSION_COOKIE, canAccessEvent, currentAdmin, currentAttendee, currentAttendeeForEvent, getNow, parseJson, publicBaseUrl, requireOrganizerOrAdmin } from "../lib/http";
import { buildIcs, icsResponse } from "../lib/ics";
import { publish, publishAll } from "../lib/live";
import { expireEventPhotos } from "../lib/photo-retention";

/**
 * Photo files from the backend's file volume (the browser never sees storage paths).
 * ?size=thumb returns a small WebP preview for the gallery grid.
 */
export const photos = new Hono();

photos.get("/:id", async (c) => {
  const variant = c.req.query("size") === "thumb" ? "thumb" : "full";
  const file = await data.getPhotoFile(c.req.param("id"), variant);
  if (!file) throw new HttpError(404, "Photo not found");
  const event = (await data.listEvents()).find((e) => e.id === file.photo.eventId);
  if (!event || !(await canAccessEvent(c, event))) throw new HttpError(404, "Photo not found");
  if ((await expireEventPhotos(event)) > 0 || arePhotosExpired(event, getNow(c).now)) {
    throw new HttpError(404, "Photo not found");
  }
  // Flagged / unchecked photos only for the organizer of their event (#89) or a platform admin (#141);
  // the same 404 for everyone else.
  const status = file.photo.status ?? "published";
  if (status !== "published") {
    if (status === "discarded" || status === "expired") throw new HttpError(404, "Photo not found");
    await adminsReady;
    const me = await currentAttendeeForEvent(c, file.photo.eventId);
    const isOrganizer = me?.role === "organizer";
    if (!isOrganizer && !(await currentAdmin(c))) throw new HttpError(404, "Photo not found");
  }
  const isDraftEvent = (event.status ?? "published") === "draft";
  return c.body(new Uint8Array(file.data), 200, {
    "Content-Type": file.contentType ?? file.photo.contentType,
    // Short TTL, not immutable: organizers can delete photos. Photos under review or in draft events are never cached publicly.
    "Cache-Control": status === "published" && !isDraftEvent ? "public, max-age=300" : "private, no-store",
  });
});

async function findPhotoEventId(photoId: string): Promise<string | null> {
  const found = await data.getPhotoFile(photoId, "thumb");
  if (found) return found.photo.eventId;
  for (const event of await data.listEvents()) {
    if ((await data.listPhotos(event.id)).some((p) => p.id === photoId)) return event.id;
  }
  return null;
}

/**
 * Who may moderate or delete a photo: an organizer (scoped to their own event) or a platform
 * admin (scoped to the photo's event, #141). An admin asking about an unknown photo gets 404.
 */
async function requirePhotoManager(c: Context, photoId: string) {
  await adminsReady;
  const admin = await currentAdmin(c);
  if (admin) {
    const eventId = await findPhotoEventId(photoId);
    if (!eventId) throw new HttpError(404, "Photo not found");
    return { id: admin.id, eventId };
  }
  const base = await currentAttendee(c);
  if (!base) throw new HttpError(401, "Not signed in");
  const eventId = await findPhotoEventId(photoId);
  if (!eventId) {
    if (base.role !== "organizer") throw new HttpError(403, "Organizers only");
    throw new HttpError(404, "Photo not found");
  }
  const me = await currentAttendeeForEvent(c, eventId);
  if (me?.role === "organizer") return { id: me.id, eventId: me.eventId };
  if (base.role === "organizer") throw new HttpError(404, "Photo not found");
  throw new HttpError(403, "Organizers only");
}

/** Organizer moderation: hide a photo from the public gallery or approve/restore it (#29). */
photos.patch("/:id/moderation", async (c) => {
  const me = await requirePhotoManager(c, c.req.param("id"));
  const { action } = await parseJson(c, PhotoModerationInput);
  const photo = (await data.listPhotos(me.eventId)).find((p) => p.id === c.req.param("id"));
  if (!photo) throw new HttpError(404, "Photo not found");
  if (photo.status === "discarded" || photo.status === "expired") {
    throw new HttpError(409, "The photo file was deleted");
  }
  const updated = await data.updatePhoto(photo.id, {
    status: action === "hide" ? "flagged" : "published",
    reviewedBy: me.id,
    reviewedAt: new Date().toISOString(),
  });
  publish(me.eventId, "photos");
  const dto: PhotoDto = {
    ...updated!,
    url: `/api/photos/${updated!.id}`,
    thumbUrl: `/api/photos/${updated!.id}?size=thumb`,
  };
  return c.json({ photo: dto });
});

photos.delete("/:id", async (c) => {
  const me = await requirePhotoManager(c, c.req.param("id"));
  if (!(await data.deletePhoto(c.req.param("id"), me.eventId))) throw new HttpError(404, "Photo not found");
  publish(me.eventId, "photos");
  return c.json({ ok: true });
});

/**
 * Personal calendar feed: /api/calendar/<token>.ics
 * Subscribe once (webcal://) in Outlook / Google / Apple and the agenda
 * stays in sync — plenary sessions + everything the attendee picked.
 */
export const calendar = new Hono();

calendar.get("/:token", async (c) => {
  const me = await data.getAttendeeByCalendarToken(c.req.param("token").replace(/\.ics$/, ""));
  if (!me) throw new HttpError(404, "Unknown calendar");
  const event = (await data.listEvents()).find((e) => e.id === me.eventId);
  if (!event) throw new HttpError(404, "Unknown calendar");
  if ((event.status ?? "published") === "draft" && me.role !== "organizer" && !(await canAccessEvent(c, event))) {
    throw new HttpError(404, "Unknown calendar");
  }
  const [all, regs, rooms] = await Promise.all([
    data.listSessions(event.id),
    data.listRegistrations(me.id),
    data.listRooms(event.id),
  ]);
  const mine = new Set(regs.map((r) => r.sessionId));
  const selected = all.filter((s) => (s.plenary && s.type !== "break") || mine.has(s.id));
  const body = buildIcs({
    calendarName: `${event.name} · my agenda`,
    event,
    sessions: selected,
    rooms,
    baseUrl: publicBaseUrl(c),
  });
  return icsResponse(body, `${event.slug}.ics`);
});

/** Demo helpers: app clock (time travel) and data reset. */
export const demo = new Hono();

demo.get("/clock", (c) => {
  const { now, overridden } = getNow(c);
  return c.json({ now: now.toISOString(), overridden });
});

demo.post("/clock", async (c) => {
  const { at } = await parseJson(c, z.object({ at: z.string().datetime({ offset: true }).nullable() }));
  if (at) setCookie(c, CLOCK_COOKIE, at, { path: "/", sameSite: "Lax" });
  else deleteCookie(c, CLOCK_COOKIE, { path: "/" });
  // Demo clock is a per-browser cookie; same-browser tabs sync over BroadcastChannel instead of global SSE.
  return c.json({ at });
});

demo.post("/reset", async (c) => {
  // Destructive: wipe the whole store. Only an organizer or platform admin may do it.
  await requireOrganizerOrAdmin(c);
  if (!data.reset) throw new HttpError(400, "Reset is not supported by this data provider");
  await data.reset();
  resetChatSessions();
  resetEventChats();
  resetCheckRuns();
  resetIndexCache();
  deleteCookie(c, CLOCK_COOKIE, { path: "/" });
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  deleteCookie(c, ADMIN_COOKIE, { path: "/" });
  // The seed only has the demo admin: bring back the ones from ADMIN_EMAILS too.
  await bootstrapAdmins();
  publishAll("reset");
  return c.json({ ok: true });
});
