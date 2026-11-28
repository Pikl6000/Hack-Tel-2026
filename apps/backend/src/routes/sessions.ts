import { Hono } from "hono";
import { FeedbackInput } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, parseJson, publicBaseUrl, requireAttendee } from "../lib/http";
import { buildIcs, icsResponse } from "../lib/ics";

export const sessions = new Hono();

async function sessionOr404(id: string) {
  const s = await data.getSession(id);
  if (!s) throw new HttpError(404, "Session not found");
  return s;
}

sessions.get("/:id", async (c) => c.json({ session: await sessionOr404(c.req.param("id")) }));

/** Called when an attendee scans the QR code at the room door. */
sessions.post("/:id/checkin", async (c) => {
  const me = await requireAttendee(c);
  const reg = await data.checkIn(me.id, c.req.param("id"));
  if (!reg) throw new HttpError(404, "Session not found");
  return c.json({ registration: reg });
});

sessions.get("/:id/feedback", async (c) => {
  const list = await data.listFeedback(c.req.param("id"));
  const average = list.length ? list.reduce((s, f) => s + f.rating, 0) / list.length : null;
  return c.json({ count: list.length, average });
});

sessions.post("/:id/feedback", async (c) => {
  const me = await requireAttendee(c);
  const sessionId = (await sessionOr404(c.req.param("id"))).id;
  const body = await parseJson(c, FeedbackInput);
  const feedback = await data.addFeedback({ sessionId, attendeeId: me.id, ...body });
  return c.json({ feedback }, 201);
});

/** Single session as .ics — "Add to calendar" for anyone. */
sessions.get("/:id/ics", async (c) => {
  const session = await sessionOr404(c.req.param("id"));
  const event = (await data.listEvents()).find((e) => e.id === session.eventId)!;
  const rooms = await data.listRooms(event.id);
  const body = buildIcs({ calendarName: event.name, event, sessions: [session], rooms, baseUrl: publicBaseUrl(c) });
  return icsResponse(body, `${session.id}.ics`);
});
