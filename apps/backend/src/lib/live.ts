import type { LiveEvent, LiveEventType } from "@hacktel/shared";

/**
 * In-process pub/sub for the SSE feed. Every open `GET /api/events/:slug/stream`
 * connection subscribes here; the routes publish after a successful write.
 *
 * Single Node process only — that is what this backend runs as. With more than
 * one instance a write on one process would not reach subscribers on another,
 * so this map would have to move to Postgres LISTEN/NOTIFY or similar.
 */
type Listener = (event: LiveEvent) => void;

const listenersByEvent = new Map<string, Set<Listener>>();

/** Subscribe to everything that changes for one event. Returns the unsubscribe. */
export function subscribe(eventId: string, listener: Listener): () => void {
  const listeners = listenersByEvent.get(eventId) ?? new Set<Listener>();
  if (!listenersByEvent.has(eventId)) listenersByEvent.set(eventId, listeners);
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    if (!listeners.size) listenersByEvent.delete(eventId);
  };
}

/** Tell every open stream of this event that something changed. Never throws. */
export function publish(eventId: string, type: LiveEventType): LiveEvent {
  const event: LiveEvent = { type, eventId, at: new Date().toISOString() };
  for (const listener of [...(listenersByEvent.get(eventId) ?? [])]) {
    try {
      listener(event);
    } catch (error) {
      // A broken connection must not stop the others (or the HTTP request that published).
      console.error("SSE listener failed", error);
    }
  }
  return event;
}

/** Open connections for one event — used by the tests. */
export function liveSubscriberCount(eventId: string): number {
  return listenersByEvent.get(eventId)?.size ?? 0;
}

/** Same as publish, for changes that are not scoped to one event (demo clock, data reset). */
export function publishAll(type: LiveEventType): LiveEvent[] {
  return [...listenersByEvent.keys()].map((eventId) => publish(eventId, type));
}
