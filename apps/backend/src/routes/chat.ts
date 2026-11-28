import { Hono } from "hono";
import { APICallError } from "ai";
import { ChatInput } from "@hacktel/shared";
import { data } from "../data";
import { aiEnabled } from "../ai/config";
import { runChat } from "../ai/chat";
import { HttpError, getNow, parseJson, requireAttendee } from "../lib/http";

/**
 * AI assistant for participants (#23, docs/AI_CHAT.md).
 *   POST /api/chat  { message, history? } → { text, cards }
 * The event is the signed-in attendee's event, never a request field.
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
}

chat.post("/", async (c) => {
  const me = await requireAttendee(c);
  if (!aiEnabled()) throw new HttpError(503, "The assistant is not available right now");
  const input = await parseJson(c, ChatInput);
  rateLimit(me.id);

  const event = (await data.listEvents()).find((e) => e.id === me.eventId);
  if (!event) throw new HttpError(404, "Event not found");

  try {
    return c.json(await runChat(input, { event, attendee: me, now: getNow(c).now }));
  } catch (err) {
    console.error("[ai] chat failed:", err instanceof APICallError ? `${err.statusCode} ${err.message}` : err);
    throw new HttpError(503, "The assistant could not answer right now, please try again");
  }
});
