import { Hono } from "hono";
import { AdminCreateInput, AdminMagicLinkLoginInput, EventDuplicateInput, EventInput, EventStatusInput, EventUpdateInput, PersonInput, RoleInput } from "@hacktel/shared";
import { adminsReady, data } from "../data";
import { ADMIN_COOKIE, HttpError, currentAdmin, eventOr404, parseJson, requireAdmin, toAdminMe, toPerson } from "../lib/http";
import { endSession, requestMagicLink, safeNext, reserveSignInMail } from "../lib/magic-link";
import { withCoordinates } from "../lib/geocode";
import { publish } from "../lib/live";
import { expireEventPhotos } from "../lib/photo-retention";
import { INTERNAL_DOMAIN } from "./auth";
import { duplicateEvent } from "../lib/duplicate-event";

/**
 * Platform admin: global accounts that create events and hand out roles.
 * Separate cookie from the attendee session, so an admin can also be signed
 * in to an event as a regular attendee.
 */
export const admin = new Hono();

// ADMIN_EMAILS are created at startup; make sure that finished before any admin request.
admin.use("*", async (_c, next) => {
  await adminsReady;
  await next();
});

/* ---------- Session ---------- */

/** Platform admins also prove ownership of their e-mail address. */
admin.post("/login", async (c) => {
  const { email, next } = await parseJson(c, AdminMagicLinkLoginInput);
  await reserveSignInMail(email);
  const found = await data.getAdminByEmail(email);
  if (!found) throw new HttpError(403, "This e-mail is not a platform admin");
  return requestMagicLink(c, { kind: "admin", id: found.id }, email, safeNext(next, "/admin", true));
});

admin.post("/logout", (c) => endSession(c, ADMIN_COOKIE));

admin.get("/me", async (c) => {
  const a = await currentAdmin(c);
  return c.json({ admin: a ? toAdminMe(a) : null });
});

/* ---------- Admins ---------- */

admin.get("/admins", async (c) => {
  await requireAdmin(c);
  return c.json({ admins: (await data.listAdmins()).map(toAdminMe) });
});

admin.post("/admins", async (c) => {
  await requireAdmin(c);
  const input = await parseJson(c, AdminCreateInput);
  if (await data.getAdminByEmail(input.email)) throw new HttpError(409, "This e-mail is already an admin");
  return c.json({ admin: toAdminMe(await data.createAdmin(input)) }, 201);
});

admin.delete("/admins/:id", async (c) => {
  const me = await requireAdmin(c);
  const target = c.req.param("id");
  if (target === me.id) throw new HttpError(409, "You cannot remove yourself");
  if (!(await data.deleteAdmin(target))) throw new HttpError(404, "Admin not found");
  return c.json({ ok: true });
});

/* ---------- Events ---------- */

admin.get("/events", async (c) => {
  await requireAdmin(c);
  const events = await data.listEvents();
  const summaries = await Promise.all(
    events.map(async (event) => {
      const [people, sessions] = await Promise.all([data.listAttendees(event.id), data.listSessions(event.id)]);
      return {
        ...event,
        counts: {
          attendees: people.length,
          organizers: people.filter((p) => p.role === "organizer").length,
          // Same count as the event home ("19 sessions"): breaks are not sessions.
          sessions: sessions.filter((s) => s.type !== "break").length,
        },
      };
    }),
  );
  return c.json({ events: summaries });
});

admin.post("/events", async (c) => {
  await requireAdmin(c);
  const input = await parseJson(c, EventInput);
  if (await data.getEvent(input.slug)) throw new HttpError(409, "This address is already taken", { field: "slug" });
  const { wifi, info, ...fields } = input;
  const event = await data.createEvent({ ...fields, venue: await withCoordinates(input.venue), info: info ?? [], ...(wifi ? { wifi } : {}) });
  return c.json({ event }, 201);
});

admin.get("/events/:slug", async (c) => {
  await requireAdmin(c);
  return c.json({ event: await eventOr404(c.req.param("slug")) });
});

admin.put("/events/:slug", async (c) => {
  await requireAdmin(c);
  const event = await eventOr404(c.req.param("slug"));
  // Full replace of the editable fields: optional ones left empty are cleared.
  const { wifi, info, status, photoRetentionDays, ...input } = await parseJson(c, EventUpdateInput);
  const updated = await data.updateEvent(event.id, {
    ...input,
    venue: await withCoordinates(input.venue, event.venue),
    // Older clients that do not send Wi-Fi / info / status / photoRetentionDays keep the stored values; null clears the Wi-Fi.
    ...(wifi !== undefined ? { wifi: wifi ?? undefined } : {}),
    ...(info !== undefined ? { info } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(photoRetentionDays !== undefined ? { photoRetentionDays } : {}),
  });
  if (updated) await expireEventPhotos(updated);
  publish(event.id, "event");
  if (photoRetentionDays !== undefined) publish(event.id, "photos");
  return c.json({ event: updated });
});

admin.patch("/events/:slug/status", async (c) => {
  await requireAdmin(c);
  const event = await eventOr404(c.req.param("slug"));
  const { status } = await parseJson(c, EventStatusInput);
  const updated = await data.updateEvent(event.id, { status });
  publish(event.id, "event");
  return c.json({ event: updated });
});

/** Duplicate an event's structure (settings, tracks, rooms, speakers, sessions) as a new draft (O-10). */
admin.post("/events/:slug/duplicate", async (c) => {
  await requireAdmin(c);
  const source = await eventOr404(c.req.param("slug"));
  const input = await parseJson(c, EventDuplicateInput);
  if (await data.getEvent(input.slug)) throw new HttpError(409, "This address is already taken", { field: "slug" });
  const event = await duplicateEvent(data, source, input);
  return c.json({ event }, 201);
});

/* ---------- People & roles ---------- */

admin.get("/events/:slug/people", async (c) => {
  await requireAdmin(c);
  const event = await eventOr404(c.req.param("slug"));
  const order = { organizer: 0, speaker: 1, attendee: 2 } as const;
  const people = (await data.listAttendees(event.id))
    .sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name))
    .map(toPerson);
  return c.json({ people });
});

/** Add someone to an event with a role, or change the role of an existing e-mail. */
admin.post("/events/:slug/people", async (c) => {
  await requireAdmin(c);
  const event = await eventOr404(c.req.param("slug"));
  const { email, name, role, country } = await parseJson(c, PersonInput);
  const existing = await data.getAttendeeByEmail(event.id, email);
  if (existing) {
    const person = await data.setAttendeeRole(existing.id, role);
    return c.json({ person: toPerson(person!) });
  }
  const isExternal = !email.endsWith(`@${INTERNAL_DOMAIN}`);
  const person = await data.createAttendee({
    eventId: event.id,
    email,
    name,
    country: country ?? (isExternal ? "Unknown" : "Slovakia"),
    isExternal,
    role,
  });
  return c.json({ person: toPerson(person) }, 201);
});

admin.patch("/events/:slug/people/:id", async (c) => {
  await requireAdmin(c);
  const event = await eventOr404(c.req.param("slug"));
  const { role } = await parseJson(c, RoleInput);
  const person = await data.getAttendeeById(c.req.param("id"));
  if (!person || person.eventId !== event.id) throw new HttpError(404, "Person not found in this event");
  return c.json({ person: toPerson((await data.setAttendeeRole(person.id, role))!) });
});
