import { Hono, type Context } from "hono";
import {
  FeedbackInput,
  OrganizerCheckInInput,
  QuestionAnsweredInput,
  QuestionInput,
  SlidesSummaryInput,
  parseTicketCode,
  type Attendee,
  type FeedbackSummary,
  type OrganizerCheckInResponse,
  type PublicAttendee,
  type RatingDistribution,
} from "@hacktel/shared";
import { createRateLimiter } from "../ai/rate-limit";
import { summarizeSessionSlides } from "../ai/slides-summary";
import { data } from "../data";
import { HttpError, canAccessEvent, currentAttendee, parseJson, publicBaseUrl, requireAttendee, requireOrganizer } from "../lib/http";
import { buildIcs, icsResponse } from "../lib/ics";
import { publish } from "../lib/live";

export const sessions = new Hono();

async function sessionOr404(c: Context, id: string, eventId?: string) {
  const s = await data.getSession(id);
  if (!s || (eventId !== undefined && s.eventId !== eventId)) throw new HttpError(404, "Session not found");
  const event = (await data.listEvents()).find((e) => e.id === s.eventId);
  if (!event || !(await canAccessEvent(c, event))) throw new HttpError(404, "Session not found");
  return s;
}

sessions.get("/:id", async (c) => c.json({ session: await sessionOr404(c, c.req.param("id")) }));

/** Check-in that never overbooks: 404 for a missing session, 409 when no seat is free (nothing is written). */
async function checkInOrThrow(attendeeId: string, sessionId: string, who: "self" | "organizer") {
  const result = await data.checkIn(attendeeId, sessionId);
  if (result.ok) return result.registration;
  if (result.reason === "not_found") throw new HttpError(404, "Session not found");
  if (result.reason === "waitlist") {
    throw new HttpError(
      409,
      who === "self" ? "You are on the waitlist, no seat is free yet" : "On the waitlist, no seat is free yet",
      { reason: "waitlist" },
    );
  }
  throw new HttpError(409, "Session is full – no free seats", { reason: "full" });
}

/** Called when an attendee scans the QR code at the room door. */
sessions.post("/:id/checkin", async (c) => {
  const me = await requireAttendee(c);
  await sessionOr404(c, c.req.param("id"), me.eventId);
  const reg = await checkInOrThrow(me.id, c.req.param("id"), "self");
  publish(me.eventId, "sessions");
  return c.json({ registration: reg });
});

/** Called by an organizer scanning an attendee's ticket QR (or entering ID/e-mail). */
sessions.post("/:id/checkin/attendee", async (c) => {
  const me = await requireOrganizer(c);
  const session = await sessionOr404(c, c.req.param("id"), me.eventId);
  const body = await parseJson(c, OrganizerCheckInInput);
  const parsed = parseTicketCode((body.ticket ?? body.attendeeId)!);

  let attendee: Attendee | null = null;
  if (parsed.kind === "invalid") {
    throw new HttpError(400, "Invalid ticket QR code");
  } else if (parsed.kind === "ticket") {
    const event = (await data.listEvents()).find((e) => e.id === session.eventId);
    if (!event || parsed.eventSlug.toLowerCase() !== event.slug.toLowerCase()) {
      throw new HttpError(400, "Ticket belongs to a different event");
    }
    attendee = await data.getAttendeeById(parsed.attendeeId);
  } else if (parsed.kind === "email") {
    attendee = await data.getAttendeeByEmail(session.eventId, parsed.email);
  } else {
    attendee = await data.getAttendeeById(parsed.attendeeId);
  }

  if (!attendee || attendee.eventId !== session.eventId) {
    throw new HttpError(404, "Attendee not found");
  }

  const alreadyCheckedIn = (await data.listRegistrations(attendee.id)).some(
    (r) => r.sessionId === session.id && r.status === "checked_in",
  );

  const registration = await checkInOrThrow(attendee.id, session.id, "organizer");
  publish(session.eventId, "sessions");

  const updatedSession = await data.getSession(session.id);
  if (!updatedSession) throw new HttpError(404, "Session not found");

  const publicAttendee: PublicAttendee = {
    id: attendee.id,
    name: attendee.name,
    email: attendee.email,
    company: attendee.company,
    country: attendee.country,
    isExternal: attendee.isExternal,
    role: attendee.role,
  };

  return c.json({
    registration,
    attendee: publicAttendee,
    alreadyCheckedIn,
    session: updatedSession,
  } satisfies OrganizerCheckInResponse);
});

sessions.get("/:id/feedback", async (c) => {
  const session = await sessionOr404(c, c.req.param("id"));
  const list = await data.listFeedback(session.id);
  const average = list.length ? list.reduce((s, f) => s + f.rating, 0) / list.length : null;
  const me = await currentAttendee(c);
  if (me?.role !== "organizer" || me.eventId !== session.eventId) {
    return c.json({ count: list.length, average } satisfies FeedbackSummary);
  }
  const distribution: RatingDistribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const f of list) {
    if (f.rating >= 1 && f.rating <= 5) {
      distribution[f.rating as 1 | 2 | 3 | 4 | 5] += 1;
    }
  }
  const comments = list
    .filter((f): f is typeof f & { comment: string } => Boolean(f.comment?.trim()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((f) => ({
      id: f.id,
      rating: f.rating,
      comment: f.comment.trim(),
      createdAt: f.createdAt,
    }));
  return c.json({ count: list.length, average, distribution, comments } satisfies FeedbackSummary);
});

sessions.post("/:id/feedback", async (c) => {
  const me = await requireAttendee(c);
  const sessionId = (await sessionOr404(c, c.req.param("id"), me.eventId)).id;
  const body = await parseJson(c, FeedbackInput);
  const feedback = await data.addFeedback({ sessionId, attendeeId: me.id, ...body });
  return c.json({ feedback }, 201);
});

sessions.get("/:id/questions", async (c) => {
  const session = await sessionOr404(c, c.req.param("id"));
  const me = await currentAttendee(c);
  const questions = await data.listQuestions(session.id, me?.id);
  c.header("Cache-Control", "private, no-store");
  return c.json({ questions });
});

sessions.post("/:id/questions", async (c) => {
  const me = await requireAttendee(c);
  const session = await sessionOr404(c, c.req.param("id"), me.eventId);
  const { text } = await parseJson(c, QuestionInput);
  const question = await data.addQuestion({ sessionId: session.id, text, author: me.name });
  return c.json({ question }, 201);
});

sessions.post("/:id/questions/:questionId/vote", async (c) => {
  const me = await requireAttendee(c);
  const session = await sessionOr404(c, c.req.param("id"), me.eventId);
  const question = await data.voteQuestion(session.id, c.req.param("questionId"), me.id);
  if (!question) throw new HttpError(404, "Question not found");
  return c.json({ question });
});

sessions.patch("/:id/questions/:questionId/answered", async (c) => {
  const me = await requireOrganizer(c);
  const session = await sessionOr404(c, c.req.param("id"), me.eventId);
  const { answered } = await parseJson(c, QuestionAnsweredInput);
  const question = await data.setQuestionAnswered(session.id, c.req.param("questionId"), answered);
  if (!question) throw new HttpError(404, "Question not found");
  return c.json({ question });
});

/** Single session as .ics — "Add to calendar" for anyone. */
sessions.get("/:id/ics", async (c) => {
  const session = await sessionOr404(c, c.req.param("id"));
  const event = (await data.listEvents()).find((e) => e.id === session.eventId)!;
  const rooms = await data.listRooms(event.id);
  const body = buildIcs({ calendarName: event.name, event, sessions: [session], rooms, baseUrl: publicBaseUrl(c) });
  return icsResponse(body, `${session.id}.ics`);
});

const summaryRateLimit = createRateLimiter(10, 60_000, "Too many slide summaries, please wait a moment");

/** On-demand AI summary of a session's presentation slides (`P-26a`, never stored). */
sessions.post("/:id/slides-summary", async (c) => {
  const me = await requireAttendee(c);
  const session = await sessionOr404(c, c.req.param("id"), me.eventId);
  const raw = await c.req.text();
  let locale: "en" | "sk" = "en";
  if (raw.trim()) {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new HttpError(400, "Invalid JSON body");
    }
    const parsed = SlidesSummaryInput.safeParse(json);
    if (!parsed.success) throw new HttpError(422, "Validation failed", parsed.error.issues);
    locale = parsed.data.locale;
  }
  summaryRateLimit(me.id);
  return c.json(await summarizeSessionSlides(session, locale));
});
