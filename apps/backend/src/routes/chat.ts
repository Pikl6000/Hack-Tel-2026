import { Hono } from "hono";
import { ChatInput, type ChatResponse } from "@hacktel/shared";
import { data } from "../data";
import { aiEnabled } from "../ai/config";
import { CHAT_TIMEOUT_MS, runChat } from "../ai/chat";
import { hydrateCards } from "../ai/cards";
import { openSession, recordExchange } from "../ai/chat-sessions";
import { createRateLimiter } from "../ai/rate-limit";
import { toHttpError } from "../ai/structured";
import { HttpError, canAccessEvent, currentAttendeeForEvent, getNow, parseJson, requireAttendee } from "../lib/http";

/**
 * AI assistant for participants (#23, docs/AI_CHAT.md).
 *   POST /api/chat  { sessionId?, message } → { sessionId, text, cards }
 * The conversation lives in a temporary in-memory chat session; the client only
 * keeps the session id. The event is the signed-in attendee's event, never a request field.
 */
export const chat = new Hono();

/** 20 questions per attendee per minute. */
const rateLimit = createRateLimiter(20, 60_000, "Too many questions, please wait a moment");

chat.post("/", async (c) => {
  const base = await requireAttendee(c);
  const slug = c.req.query("eventSlug");
  let me = base;
  if (slug) {
    const target = await data.getEvent(slug);
    if (!target) throw new HttpError(404, "Event not found");
    const resolved = await currentAttendeeForEvent(c, target.id);
    if (!resolved) throw new HttpError(401, "Not signed in to this event");
    me = resolved;
  }
  if (!aiEnabled()) throw new HttpError(503, "The assistant is not available right now");
  const input = await parseJson(c, ChatInput);
  rateLimit(me.id);

  const event = (await data.listEvents()).find((e) => e.id === me.eventId);
  if (!event || !(await canAccessEvent(c, event))) throw new HttpError(404, "Event not found");

  const session = await openSession(input.sessionId, { attendeeId: me.id, eventId: event.id });
  const { now, overridden } = getNow(c);
  let answer: Awaited<ReturnType<typeof runChat>>;
  try {
    answer = await runChat(
      { message: input.message, history: [...session.turns], summary: session.summary },
      { event, attendee: me, now, clockOverridden: overridden },
    );
  } catch (err) {
    throw toHttpError(err, CHAT_TIMEOUT_MS);
  }

  // Only a full exchange becomes context; a failed answer leaves the session as it was.
  recordExchange(session, input.message, answer.text);
  const cards = answer.cards.length ? hydrateCards(answer.cards, event, await answer.load(), now) : [];
  return c.json({ sessionId: session.id, text: answer.text, cards } satisfies ChatResponse);
});
