import { Hono } from "hono";
import { RegisterInput } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, canAccessEvent, parseJson, requireAttendee } from "../lib/http";
import { publish } from "../lib/live";

/** Personal agenda of the signed-in attendee: /api/me/registrations */
export const registrations = new Hono();

registrations.get("/", async (c) => {
  const me = await requireAttendee(c);
  return c.json({ registrations: await data.listRegistrations(me.id) });
});

registrations.post("/", async (c) => {
  const me = await requireAttendee(c);
  const { sessionId } = await parseJson(c, RegisterInput);
  // Accounts are per event: sessions of other events do not exist for this attendee.
  const session = await data.getSession(sessionId);
  if (!session || session.eventId !== me.eventId) throw new HttpError(404, "Session not found");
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
  const me = await requireAttendee(c);
  const sessionId = c.req.query("sessionId");
  if (!sessionId) throw new HttpError(400, "sessionId query parameter is required");
  await data.unregister(me.id, sessionId);
  publish(me.eventId, "sessions");
  return c.json({ ok: true });
});
