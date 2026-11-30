import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import type { z } from "zod";
import type { Admin, Attendee, EventConfig } from "@hacktel/shared";
import { adminsReady, data } from "../data";
import { hashToken } from "./tokens";

export const SESSION_COOKIE = "ba_session";
export const CLOCK_COOKIE = "ba_now";
export const ADMIN_COOKIE = "ba_admin";

/** Thrown from handlers, turned into a JSON error by app.onError. */
export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 503,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function parseJson<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(422, "Validation failed", parsed.error.issues);
  return parsed.data;
}

/**
 * Opaque session cookie issued only after consuming an e-mail link.
 * Later: Auth.js / Entra ID for staff — guests keep the magic link.
 */
export async function currentAttendee(c: Context): Promise<Attendee | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const session = await data.getAuthSession(hashToken(token), authNow());
  return session?.kind === "attendee" ? data.getAttendeeById(session.id) : null;
}

/**
 * Resolves the signed-in attendee for a specific event.
 * If the session cookie belongs to another event, looks up the attendee with the
 * same verified e-mail in `eventId` so switching events never signs the user out.
 */
export async function currentAttendeeForEvent(c: Context, eventId: string): Promise<Attendee | null> {
  const me = await currentAttendee(c);
  if (!me) return null;
  if (me.eventId === eventId) return me;
  return data.getAttendeeByEmail(eventId, me.email);
}

export async function requireAttendee(c: Context) {
  const me = await currentAttendee(c);
  if (!me) throw new HttpError(401, "Not signed in");
  return me;
}

export async function requireOrganizer(c: Context) {
  const me = await requireAttendee(c);
  if (me.role !== "organizer") throw new HttpError(403, "Organizers only");
  return me;
}

/** Platform admin or any event organizer (for non-event-scoped organizer tools like /api/ai/usage). */
export async function requireOrganizerOrAdmin(c: Context) {
  await adminsReady;
  const admin = await currentAdmin(c);
  if (admin) return { id: admin.id, name: admin.name };
  const me = await requireOrganizer(c);
  return { id: me.id, name: me.name };
}

/**
 * "Now" for the app. The event is in May 2027, so for demos the clock can be
 * overridden with a cookie (demo clock widget) or the DEMO_NOW env variable.
 */
export function getNow(c: Context) {
  const override = getCookie(c, CLOCK_COOKIE) ?? process.env.DEMO_NOW;
  if (override) {
    const d = new Date(override);
    if (!Number.isNaN(d.getTime())) return { now: d, overridden: true };
  }
  return { now: new Date(), overridden: false };
}

/**
 * Clock for sign-in links and sessions. Follows the server-wide DEMO_NOW (tests, frozen demo
 * server) but NOT the per-browser demo-clock cookie: moving the demo clock to the event day
 * (months ahead) must not expire everyone's 14-day session or 15-minute link.
 */
export function authNow() {
  const fixed = process.env.DEMO_NOW ? Date.parse(process.env.DEMO_NOW) : NaN;
  return Number.isNaN(fixed) ? Date.now() : fixed;
}

/** Public URL of the frontend, used for links inside .ics files. */
export function publicBaseUrl(c: Context) {
  const firstFrontend = process.env.FRONTEND_URL?.split(",")[0]?.trim();
  if (firstFrontend) return firstFrontend.replace(/\/$/, "");
  const proto = c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol.replace(":", "");
  const host = c.req.header("x-forwarded-host") ?? c.req.header("host");
  return `${proto}://${host}`;
}

export async function eventOr404(slug: string) {
  const event = await data.getEvent(slug);
  if (!event) throw new HttpError(404, "Event not found");
  return event;
}

/** True when the caller is allowed to see this event (non-draft, platform admin, or its organizer). */
export async function canAccessEvent(c: Context, event: EventConfig): Promise<boolean> {
  if ((event.status ?? "published") !== "draft") return true;
  await adminsReady;
  if (await currentAdmin(c)) return true;
  const me = await currentAttendeeForEvent(c, event.id);
  return Boolean(me && me.role === "organizer");
}

/** Like eventOr404, but hides draft events from everyone except admins and the event's organizers. */
export async function visibleEventOr404(c: Context, slug: string) {
  const event = await eventOr404(slug);
  if (!(await canAccessEvent(c, event))) throw new HttpError(404, "Event not found");
  return event;
}

export function toMe(a: Attendee) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { token, calendarToken, ...rest } = a;
  return { ...rest, calendarPath: `/api/calendar/${calendarToken ?? token}.ics` };
}

/** Platform admin from the separate opaque admin session cookie. */
export async function currentAdmin(c: Context): Promise<Admin | null> {
  const token = getCookie(c, ADMIN_COOKIE);
  if (!token) return null;
  const session = await data.getAuthSession(hashToken(token), authNow());
  return session?.kind === "admin" ? (await data.listAdmins()).find((a) => a.id === session.id) ?? null : null;
}

export async function requireAdmin(c: Context) {
  const admin = await currentAdmin(c);
  if (!admin) throw new HttpError(401, "Admin sign-in required");
  return admin;
}

export function toAdminMe(a: Admin) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { token, ...rest } = a;
  return rest;
}

export function toPerson(a: Attendee) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { token, calendarToken, ...rest } = a;
  return rest;
}

/**
 * Who may manage an event (program, photos, materials, announcements, check-in):
 * a platform admin, or an organizer of that event.
 */
export async function requireEventEditor(c: Context, event: EventConfig) {
  await adminsReady;
  const admin = await currentAdmin(c);
  if (admin) return { id: admin.id, name: admin.name };
  const baseMe = await currentAttendee(c);
  if (!baseMe) throw new HttpError(401, "Not signed in");
  const me = baseMe.eventId === event.id ? baseMe : await data.getAttendeeByEmail(event.id, baseMe.email);
  if (!me || me.role !== "organizer") throw new HttpError(403, "Organizers only");
  return { id: me.id, name: me.name };
}
