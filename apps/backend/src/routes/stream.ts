import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { LiveEvent, LiveStreamReady } from "@hacktel/shared";
import { getNow, visibleEventOr404 } from "../lib/http";
import { subscribe } from "../lib/live";

/** Idle connections get a comment frame this often, so proxies don't time them out. */
const HEARTBEAT_MS = 20_000;
/** The heartbeat wait is sliced so a disconnect is noticed within a second. */
const SLICE_MS = 1_000;
/** How long the browser waits before reconnecting after a dropped connection. */
const RETRY_MS = 3_000;

/**
 * Realtime event feed. One connection per open tab; every frame is a plain
 * "something changed, re-fetch" hint, so the payload stays tiny and the pages
 * keep rendering from the same server components as before.
 */
export const stream = new Hono();

stream.get("/:slug/stream", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  // Nginx-style proxies buffer responses unless told otherwise; this keeps frames flowing.
  c.header("X-Accel-Buffering", "no");

  return streamSSE(c, async (sse) => {
    const ready: LiveStreamReady = { eventId: event.id, at: getNow(c).now.toISOString() };
    // Sent immediately: proves the connection is not buffered and resets the reconnect timer.
    await sse.writeSSE({ event: "ready", data: JSON.stringify(ready), retry: RETRY_MS });

    const unsubscribe = subscribe(event.id, (live: LiveEvent) => {
      void sse.writeSSE({ event: live.type, data: JSON.stringify(live) }).catch(() => unsubscribe());
    });
    sse.onAbort(unsubscribe);

    // `streamSSE` closes the stream as soon as this callback resolves, so it has to stay pending.
    while (!sse.aborted && !sse.closed) {
      for (let waited = 0; waited < HEARTBEAT_MS && !sse.aborted && !sse.closed; waited += SLICE_MS) {
        await sse.sleep(SLICE_MS);
      }
      if (sse.aborted || sse.closed) break;
      await sse.write(": ping\n\n");
    }
    unsubscribe();
  });
});
