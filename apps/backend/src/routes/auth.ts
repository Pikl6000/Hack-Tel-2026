import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { LoginInput } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, SESSION_COOKIE, currentAttendee, eventOr404, parseJson, toMe } from "../lib/http";

export const INTERNAL_DOMAIN = "techforward.example";

export const auth = new Hono();

/**
 * Mock "magic link": known e-mail → signed in immediately.
 * Unknown e-mail + name → registers a new attendee.
 * Real version: e-mail a one-time link; internal staff use Entra ID.
 */
auth.post("/login", async (c) => {
  const { email, name, country, eventSlug } = await parseJson(c, LoginInput);
  const event = eventSlug ? await eventOr404(eventSlug) : (await data.listEvents())[0];
  if (!event) throw new HttpError(404, "Event not found");
  let attendee = await data.getAttendeeByEmail(event.id, email);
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
  setCookie(c, SESSION_COOKIE, attendee.token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
  return c.json({ attendee: toMe(attendee) });
});

auth.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

export const me = new Hono();

me.get("/", async (c) => {
  const a = await currentAttendee(c);
  return c.json({ attendee: a ? toMe(a) : null });
});
