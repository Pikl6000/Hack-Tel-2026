import { Hono } from "hono";
import { MagicLinkLoginInput, MagicLinkVerifyInput, type CalendarRotateResponse, type MagicLinkVerifiedResponse } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, SESSION_COOKIE, authNow, canAccessEvent, currentAttendee, currentAttendeeForEvent, eventOr404, parseJson, requireAttendee, toMe } from "../lib/http";

import { endSession, issueSession, requestMagicLink, safeNext, reserveSignInMail, requireSignInConfirmation } from "../lib/magic-link";
import { hashToken } from "../lib/tokens";

export const INTERNAL_DOMAIN = "techforward.example";

export const auth = new Hono();

auth.post("/login", async (c) => {
  const { email, name, country, eventSlug, next } = await parseJson(c, MagicLinkLoginInput);
  await reserveSignInMail(email);
  const event = eventSlug
    ? await eventOr404(eventSlug)
    : (await data.listEvents()).find((e) => (e.status ?? "published") !== "draft");
  if (!event) throw new HttpError(404, "Event not found");
  let attendee = await data.getAttendeeByEmail(event.id, email);
  if ((event.status ?? "published") === "draft") {
    const allowed = (await canAccessEvent(c, event)) || attendee?.role === "organizer";
    if (!allowed) throw new HttpError(404, "Event not found");
  }
  if (!attendee) {
    if (!name) throw new HttpError(404, "Unknown e-mail — add your name to register", { needsName: true });
    const isExternal = !email.endsWith(`@${INTERNAL_DOMAIN}`);
    attendee = await data.createAttendee({
      eventId: event.id,
      email,
      name,
      country: country ?? (isExternal ? "Unknown" : "Slovakia"),
      isExternal,
      role: "attendee",
    });
  }
  return requestMagicLink(c, { kind: "attendee", id: attendee.id }, email, safeNext(next, `/e/${event.slug}/my`));
});

auth.post("/verify", async (c) => {
  requireSignInConfirmation(c);
  const { token } = await parseJson(c, MagicLinkVerifyInput);
  const link = await data.consumeMagicLink(hashToken(token), authNow());
  if (!link) throw new HttpError(401, "This sign-in link has expired or has already been used. Request a new link.");
  const exists = link.kind === "attendee"
    ? await data.getAttendeeById(link.id)
    : (await data.listAdmins()).find((a) => a.id === link.id);
  if (!exists) throw new HttpError(401, "This account is no longer available.");
  await issueSession(c, link);
  return c.json({ next: safeNext(link.next, link.kind === "admin" ? "/admin" : "/", link.kind === "admin") } satisfies MagicLinkVerifiedResponse);
});

auth.post("/logout", (c) => endSession(c, SESSION_COOKIE));

export const me = new Hono();

me.get("/", async (c) => {
  const slug = c.req.query("eventSlug");
  if (slug) {
    const event = await data.getEvent(slug);
    if (!event) return c.json({ attendee: null });
    const a = await currentAttendeeForEvent(c, event.id);
    return c.json({ attendee: a ? toMe(a) : null });
  }
  const a = await currentAttendee(c);
  return c.json({ attendee: a ? toMe(a) : null });
});

/** Rotate the attendee's dedicated calendar feed token; the previous link stops working immediately (#30). */
me.post("/calendar/rotate", async (c) => {
  const base = await requireAttendee(c);
  const slug = c.req.query("eventSlug");
  let a = base;
  if (slug) {
    const event = await data.getEvent(slug);
    if (!event) throw new HttpError(404, "Event not found");
    const resolved = await currentAttendeeForEvent(c, event.id);
    if (!resolved) throw new HttpError(404, "Attendee not found");
    a = resolved;
  }
  const nextToken = await data.rotateCalendarToken(a.id);
  if (!nextToken) throw new HttpError(404, "Attendee not found");
  return c.json({ calendarPath: `/api/calendar/${nextToken}.ics` } satisfies CalendarRotateResponse);
});
