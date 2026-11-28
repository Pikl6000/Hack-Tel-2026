import { z } from "zod";

/**
 * AI assistant (#23, docs/AI_CHAT.md).
 *
 * Conversations are temporary chat sessions kept in the backend's memory
 * (decision 2026-11-28): the client sends only the session id and the new
 * message; the backend keeps the last turns and an AI-written summary of the
 * older ones as context. Nothing is written to the database, and a session
 * expires after a while without activity.
 * The event is never part of a request; the backend takes it from the
 * signed-in attendee, so the model cannot read another event's data.
 */

export const CHAT_MAX_MESSAGE = 1000;

export const ChatInput = z.object({
  /** Omit for a new conversation; an unknown or expired id also starts a new one. */
  sessionId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(CHAT_MAX_MESSAGE),
});
export type ChatRequest = z.infer<typeof ChatInput>;

export type ChatTurn = { role: "user" | "assistant"; content: string };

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

export const CHAT_MAX_CARDS = 8;

/* ---------- Response of POST /api/chat (docs/AI_CHAT.md) ---------- */

export type ChatSessionStatus = "upcoming" | "live" | "ended";

export type ChatSessionCardData = {
  title: string;
  type: "keynote" | "talk" | "workshop" | "panel" | "break" | "networking";
  start: string;
  end: string;
  status: ChatSessionStatus;
  room?: { id: string; name: string; floor?: string };
  track?: { name: string; color: string };
  speakers: { id: string; name: string }[];
  language: string;
  plenary: boolean;
  seats: { going: number; capacity: number };
  hasSlides: boolean;
  hasRecording: boolean;
  href: string;
};

export type ChatRoomCardData = {
  name: string;
  floor?: string;
  directions?: string;
  capacity: number;
  status: "live" | "scheduled" | "idle";
  now?: { sessionId: string; title: string; end: string; checkedIn: number; capacity: number };
  next?: { sessionId: string; title: string; start: string };
  href: string;
};

export type ChatSpeakerCardData = {
  name: string;
  title: string;
  company: string;
  country: string;
  photoUrl?: string;
  sessions: { id: string; title: string; start: string }[];
  href: string;
};

export type ChatAnnouncementCardData = { message: string; level: "info" | "warning"; createdAt: string };

export type ChatMaterialCardData = {
  title: string;
  description?: string;
  kind: "slides" | "document" | "other";
  fileName: string;
  session?: { id: string; title: string };
  href?: string;
};

export type ChatInfoCardData = { title: string; body: string; href: string };

/** A card with the data the backend filled in from the event. */
export type ChatCardView =
  | { type: "session"; id: string; data: ChatSessionCardData }
  | { type: "room"; id: string; data: ChatRoomCardData }
  | { type: "speaker"; id: string; data: ChatSpeakerCardData }
  | { type: "announcement"; id: string; data: ChatAnnouncementCardData }
  | { type: "material"; id: string; data: ChatMaterialCardData }
  | { type: "info"; title: string; data: ChatInfoCardData };

/** POST /api/chat. Keep `sessionId` for the next message of the same conversation. */
export type ChatResponse = { sessionId: string; text: string; cards: ChatCardView[] };
