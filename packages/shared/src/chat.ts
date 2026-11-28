import { z } from "zod";

/**
 * AI assistant for participants (#23).
 *
 * The server keeps no chat history: the client may send the last few turns
 * along with the new message, and they live only in the browser tab.
 * The event is never part of the request; the backend takes it from the
 * signed-in attendee, so the model cannot read another event's data.
 */

export const CHAT_MAX_MESSAGE = 1000;
export const CHAT_MAX_HISTORY = 10;

export const ChatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});
export type ChatTurn = z.infer<typeof ChatTurnSchema>;

export const ChatInput = z.object({
  message: z.string().trim().min(1).max(CHAT_MAX_MESSAGE),
  history: z.array(ChatTurnSchema).max(CHAT_MAX_HISTORY).default([]),
});
export type ChatRequest = z.infer<typeof ChatInput>;

/**
 * A card the UI renders under the answer. The model only picks the type and
 * the id; the frontend loads and shows the real data, so a card can never
 * show something the event does not contain.
 */
export const ChatCardSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("session"), id: z.string() }),
  z.object({ type: z.literal("room"), id: z.string() }),
  z.object({ type: z.literal("speaker"), id: z.string() }),
  z.object({ type: z.literal("announcement"), id: z.string() }),
  z.object({ type: z.literal("material"), id: z.string() }),
  /** Practical info entry of the event, by its title (EventConfig.info). */
  z.object({ type: z.literal("info"), title: z.string() }),
]);
export type ChatCard = z.infer<typeof ChatCardSchema>;
export type ChatCardType = ChatCard["type"];

export const ChatAnswerSchema = z.object({
  /** Markdown text of the answer, in the language of the question. */
  text: z.string(),
  cards: z.array(ChatCardSchema).max(8),
});
export type ChatAnswer = z.infer<typeof ChatAnswerSchema>;
