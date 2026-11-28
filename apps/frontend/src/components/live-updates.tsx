"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { LiveEventType } from "@hacktel/shared";

/**
 * Keeps the current page fresh over Server-Sent Events instead of polling.
 * The stream only says *that* something changed, so we re-render the same
 * server components with `router.refresh()` — no client-side data layer.
 *
 * EventSource reconnects on its own (the server sends a `retry:` hint); we only
 * step in when the browser gives up, e.g. after a 404 while the API restarts.
 */
const DEBOUNCE_MS = 150;
/** Bursts (one check-in writes several rows) collapse into a single refresh. */
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
/** Safety net for browsers without EventSource (or behind a proxy that eats the stream). */
const FALLBACK_POLL_MS = 20_000;

export function LiveUpdates({ slug }: { slug: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    let source: EventSource | undefined;
    let debounce: number | undefined;
    let retry: number | undefined;
    let poll: number | undefined;
    let attempt = 0;
    let disposed = false;
    let stale = false;

    function refreshNow() {
      window.clearTimeout(debounce);
      debounce = undefined;
      // A hidden tab refetches on the visibility change instead — that is when it gets looked at.
      if (document.visibilityState !== "visible") {
        stale = true;
        return;
      }
      stale = false;
      routerRef.current.refresh();
    }

    function schedule() {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(refreshNow, DEBOUNCE_MS);
    }

    function connect() {
      if (disposed) return;
      const next = new EventSource(`/api/events/${encodeURIComponent(slug)}/stream`);
      source = next;

      next.addEventListener("ready", () => {
        attempt = 0;
        // Missed updates while nobody was watching.
        if (stale) refreshNow();
      });
      for (const type of ["announcement", "sessions", "photos", "event", "clock", "reset"] satisfies LiveEventType[]) {
        next.addEventListener(type, schedule);
      }
      next.onerror = () => {
        // CONNECTING means the browser is already retrying; CLOSED means it stopped for good.
        if (disposed || next.readyState !== EventSource.CLOSED) return;
        next.close();
        const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
        attempt += 1;
        retry = window.setTimeout(connect, wait);
      };
    }

    function onVisible() {
      if (document.visibilityState === "visible" && stale) refreshNow();
    }

    if (typeof EventSource === "undefined") {
      // Very old browser: keep the page usable with a slow poll, like before but rarer.
      poll = window.setInterval(schedule, FALLBACK_POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        window.clearInterval(poll);
        document.removeEventListener("visibilitychange", onVisible);
      };
    }

    connect();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      window.clearTimeout(debounce);
      window.clearTimeout(retry);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      source?.close();
    };
  }, [slug]);

  return null;
}
