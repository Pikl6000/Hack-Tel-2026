import { Hono } from "hono";
import { RegisterInput } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, canAccessEvent, currentAttendeeForEvent, parseJson, requireAttendee } from "../lib/http";
import { publish } from "../lib/live";

/** Personal agenda of the signed-in attendee: /api/me/registrations */
export const registrations = new Hono();

registrations.get("/", async (c) => {
  const base = await requireAttendee(c);
  const slug = c.req.query("eventSlug");
  let me = base;
  if (slug) {
    const event = await data.getEvent(slug);
    if (!event) return c.json({ registrations: [] });
    const resolved = await currentAttendeeForEvent(c, event.id);
    if (!resolved) return c.json({ registrations: [] });
    me = resolved;
  }
  return c.json({ registrations: await data.listRegistrations(me.id) });
});

registrations.post("/", async (c) => {
  await requireAttendee(c);
  const { sessionId } = await parseJson(c, RegisterInput);
  // Accounts are per event: sessions of other events do not exist for this attendee unless they belong to that event too.
  const session = await data.getSession(sessionId);
  if (!session) throw new HttpError(404, "Session not found");
  const me = await currentAttendeeForEvent(c, session.eventId);
  if (!me) throw new HttpError(404, "Session not found");
  const event = (await data.listEvents()).find((e) => e.id === session.eventId);
  if (!event || !(await canAccessEvent(c, event))) throw new HttpError(404, "Session not found");
  const result = await data.register(me.id, sessionId);
  if (!result.ok) {
    throw result.reason === "not_found"
      ? new HttpError(404, "Session not found")
      : new HttpError(409, "Plenary sessions are open to everyone — no registration needed");
  }
  // Seat counts and waitlists moved: every open agenda/now page should re-fetch.
  publish(me.eventId, "sessions");
  return c.json(
    {
      registration: result.registration,
      conflicts: result.conflicts.map(({ id, title, start, end }) => ({ id, title, start, end })),
    },
    201,
  );
});

registrations.delete("/", async (c) => {
  const base = await requireAttendee(c);
  const sessionId = c.req.query("sessionId");
  if (!sessionId) throw new HttpError(400, "sessionId query parameter is required");
  const session = await data.getSession(sessionId);
  const me = session ? ((await currentAttendeeForEvent(c, session.eventId)) ?? base) : base;
  await data.unregister(me.id, sessionId);
  publish(me.eventId, "sessions");
  return c.json({ ok: true });
});
