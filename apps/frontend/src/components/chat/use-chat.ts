"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Reusable chat state for any AI chat endpoint that speaks the
 * `{ sessionId?, message } → { sessionId, text, … }` contract (docs/AI_CHAT.md).
 * Used by the attendee assistant (#23); the event-creation chat (#22) can use it
 * with its own endpoint and read the rest of each response in `onResponse`.
 *
 * The conversation is kept in sessionStorage under `storageKey`, so it survives
 * page navigation and closing the panel, but not closing the tab.
 */

export type ChatRole = "user" | "assistant";

export type ChatMessage<TExtra = unknown> = {
  id: string;
  role: ChatRole;
  text: string;
  /** Anything the caller derives from the response (e.g. answer cards). */
  extra?: TExtra;
};

export type ChatError = "unavailable" | "rate" | "auth" | "invalid" | "failed";

type BaseResponse = { sessionId: string; text: string };

export type UseChatOptions<TResponse extends BaseResponse, TExtra> = {
  /** Same-origin path, e.g. "/api/chat". */
  endpoint: string;
  /** sessionStorage key; include the event and user so conversations never mix. */
  storageKey: string;
  /** Picks what to keep with the assistant message, e.g. `(r) => r.cards`. */
  toExtra?: (response: TResponse) => TExtra | undefined;
  /** Called after every successful answer with the full response. */
  onResponse?: (response: TResponse) => void;
};

type Stored<TExtra> = { sessionId?: string; messages: ChatMessage<TExtra>[] };

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

function read<TExtra>(key: string): Stored<TExtra> {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Stored<TExtra>;
      if (Array.isArray(parsed.messages)) return parsed;
    }
  } catch {}
  return { messages: [] };
}

function write<TExtra>(key: string, value: Stored<TExtra>) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function errorFor(status: number): ChatError {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate";
  if (status === 503) return "unavailable";
  if (status === 400 || status === 422) return "invalid";
  return "failed";
}

export function useChat<TResponse extends BaseResponse, TExtra = unknown>({
  endpoint,
  storageKey,
  toExtra,
  onResponse,
}: UseChatOptions<TResponse, TExtra>) {
  const [messages, setMessages] = useState<ChatMessage<TExtra>[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  /** The message that failed, so the UI can offer "Try again". */
  const [failed, setFailed] = useState<string | null>(null);
  const sessionId = useRef<string | undefined>(undefined);
  const controller = useRef<AbortController | null>(null);
  // Latest callbacks without re-creating `send` on every render.
  const callbacks = useRef({ toExtra, onResponse });
  callbacks.current = { toExtra, onResponse };

  useEffect(() => {
    const stored = read<TExtra>(storageKey);
    sessionId.current = stored.sessionId;
    setMessages(stored.messages);
    setError(null);
    setFailed(null);
  }, [storageKey]);

  useEffect(() => () => controller.current?.abort(), []);

  const send = useCallback(
    async (raw: string) => {
      const message = raw.trim();
      if (!message || controller.current) return false;
      const ac = new AbortController();
      controller.current = ac;
      setPending(true);
      setError(null);
      setFailed(null);
      const userMessage: ChatMessage<TExtra> = { id: newId(), role: "user", text: message };
      setMessages((prev) => [...prev, userMessage]);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(sessionId.current ? { sessionId: sessionId.current, message } : { message }),
          signal: ac.signal,
        });
        if (!res.ok) throw Object.assign(new Error("chat failed"), { status: res.status });
        const body = (await res.json()) as TResponse;
        sessionId.current = body.sessionId;
        const answer: ChatMessage<TExtra> = { id: newId(), role: "assistant", text: body.text, extra: callbacks.current.toExtra?.(body) };
        setMessages((prev) => {
          const next = [...prev, answer];
          write(storageKey, { sessionId: body.sessionId, messages: next });
          return next;
        });
        callbacks.current.onResponse?.(body);
        return true;
      } catch (err) {
        if (ac.signal.aborted) return false;
        // The backend does not keep a failed question, so drop it here too and offer a retry.
        setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
        setError(errorFor((err as { status?: number }).status ?? 0));
        setFailed(message);
        return false;
      } finally {
        if (controller.current === ac) controller.current = null;
        setPending(false);
      }
    },
    [endpoint, storageKey],
  );

  const retry = useCallback(() => (failed ? send(failed) : Promise.resolve(false)), [failed, send]);

  /** Start over: forgets the conversation here; the backend session simply expires. */
  const reset = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    sessionId.current = undefined;
    setMessages([]);
    setPending(false);
    setError(null);
    setFailed(null);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
  }, [storageKey]);

  return { messages, pending, error, failed, send, retry, reset };
}
