import { Hono } from "hono";
import { APICallError, RetryError } from "ai";
import { ChatInput, type ChatResponse } from "@hacktel/shared";
import { data } from "../data";
import { aiEnabled } from "../ai/config";
import { runChat } from "../ai/chat";
import { hydrateCards } from "../ai/cards";
import { openSession, recordExchange } from "../ai/chat-sessions";
import { HttpError, getNow, parseJson, requireAttendee } from "../lib/http";

/**
 * AI assistant for participants (#23, docs/AI_CHAT.md).
 *   POST /api/chat  { sessionId?, message } → { sessionId, text, cards }
 * The conversation lives in a temporary in-memory chat session; the client only
 * keeps the session id. The event is the signed-in attendee's event, never a request field.
 */
export const chat = new Hono();

const LIMIT = 20; // questions per attendee per window
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

function rateLimit(attendeeId: string) {
  const now = Date.now();
  const recent = (hits.get(attendeeId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) throw new HttpError(429, "Too many questions, please wait a moment");
  recent.push(now);
  hits.set(attendeeId, recent);
  // Keep the map small: drop attendees without recent questions now and then.
  if (hits.size > 1000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
}

chat.post("/", async (c) => {
  const me = await requireAttendee(c);
  if (!aiEnabled()) throw new HttpError(503, "The assistant is not available right now");
  const input = await parseJson(c, ChatInput);
  rateLimit(me.id);

  const event = (await data.listEvents()).find((e) => e.id === me.eventId);
  if (!event) throw new HttpError(404, "Event not found");

  const session = await openSession(input.sessionId, { attendeeId: me.id, eventId: event.id });
  const { now, overridden } = getNow(c);
  let answer: Awaited<ReturnType<typeof runChat>>;
  try {
    answer = await runChat(
      { message: input.message, history: [...session.turns], summary: session.summary },
      { event, attendee: me, now, clockOverridden: overridden },
    );
  } catch (err) {
    // Short log only: a RetryError wraps the request, including the user's messages and the tool definitions.
    const cause = RetryError.isInstance(err) ? err.lastError : err;
    const detail = APICallError.isInstance(cause) ? `${cause.statusCode ?? ""} ${cause.message}` : cause instanceof Error ? `${cause.name}: ${cause.message}` : "unknown error";
    console.error(`[ai] chat failed: ${detail.slice(0, 300)}`);
    throw new HttpError(503, "The assistant could not answer right now, please try again");
  }

  // Only a full exchange becomes context; a failed answer leaves the session as it was.
  recordExchange(session, input.message, answer.text);
  const cards = answer.cards.length ? hydrateCards(answer.cards, event, await answer.load(), now) : [];
  return c.json({ sessionId: session.id, text: answer.text, cards } satisfies ChatResponse);
});
