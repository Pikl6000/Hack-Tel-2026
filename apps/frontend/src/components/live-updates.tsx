"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { LiveEventType } from "@hacktel/shared";
import { DEMO_CLOCK_CHANNEL } from "./demo-clock";

/**
 * Keeps the current page fresh over Server-Sent Events instead of polling.
 * The stream only says *that* something changed, so we re-render the same
 * server components with `router.refresh()` — no client-side data layer.
 *
 * Hidden tabs close their EventSource to free HTTP/1.1 connection slots and
 * mobile battery, then reconnect and catch up as soon as they become visible.
 */
const DEBOUNCE_MS = 150;
/** High-frequency seat/check-in updates coalesce to at most one refresh every 4 s. */
const SESSIONS_THROTTLE_MS = 4_000;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
/** Safety net for browsers without EventSource (or behind a proxy that eats the stream). */
const FALLBACK_POLL_MS = 20_000;

const URGENT_EVENTS = ["announcement", "photos", "materials", "event", "reset"] satisfies Exclude<
  LiveEventType,
  "sessions"
>[];

export function LiveUpdates({ slug }: { slug: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    let source: EventSource | undefined;
    let urgentTimer: number | undefined;
    let sessionsTimer: number | undefined;
    let retry: number | undefined;
    let poll: number | undefined;
    let clockChannel: BroadcastChannel | undefined;
    let attempt = 0;
    let disposed = false;
    let connectedOnce = false;
    let stale = false;
    let lastRefreshAt = 0;

    function refreshNow() {
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      urgentTimer = undefined;
      sessionsTimer = undefined;
      if (document.visibilityState !== "visible") {
        stale = true;
        return;
      }
      stale = false;
      lastRefreshAt = Date.now();
      routerRef.current.refresh();
    }

    function scheduleUrgent() {
      if (document.visibilityState !== "visible") {
        stale = true;
        return;
      }
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      sessionsTimer = undefined;
      urgentTimer = window.setTimeout(refreshNow, DEBOUNCE_MS);
    }

    function scheduleSessions() {
      if (document.visibilityState !== "visible") {
        stale = true;
        return;
      }
      if (urgentTimer !== undefined || sessionsTimer !== undefined) return;
      const wait = Math.max(DEBOUNCE_MS, SESSIONS_THROTTLE_MS - (Date.now() - lastRefreshAt));
      sessionsTimer = window.setTimeout(refreshNow, wait);
    }

    function disconnect() {
      window.clearTimeout(retry);
      retry = undefined;
      if (source) {
        source.close();
        source = undefined;
      }
    }

    function connect() {
      if (disposed || source || document.visibilityState !== "visible") return;
      const next = new EventSource(`/api/events/${encodeURIComponent(slug)}/stream`);
      source = next;

      next.addEventListener("ready", () => {
        attempt = 0;
        // Reconnect after mobile sleep, Wi-Fi drop or hidden-tab pause: catch up missed updates.
        if (connectedOnce || stale) refreshNow();
        connectedOnce = true;
      });
      for (const type of URGENT_EVENTS) {
        next.addEventListener(type, scheduleUrgent);
      }
      next.addEventListener("sessions" satisfies LiveEventType, scheduleSessions);
      next.onerror = () => {
        // CONNECTING means the browser is already retrying; CLOSED means it stopped for good.
        if (disposed || next.readyState !== EventSource.CLOSED) return;
        next.close();
        if (source === next) source = undefined;
        if (document.visibilityState !== "visible") {
          stale = true;
          return;
        }
        const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
        attempt += 1;
        retry = window.setTimeout(connect, wait);
      };
    }

    function onVisible() {
      if (document.visibilityState === "visible") {
        if (typeof EventSource !== "undefined") connect();
        if (stale) refreshNow();
      } else {
        // Free the connection while hidden; reconnect + refresh on return.
        stale = true;
        disconnect();
      }
    }

    if (typeof BroadcastChannel !== "undefined") {
      try {
        clockChannel = new BroadcastChannel(DEMO_CLOCK_CHANNEL);
        clockChannel.onmessage = scheduleUrgent;
      } catch {
        clockChannel = undefined;
      }
    }

    if (typeof EventSource === "undefined") {
      poll = window.setInterval(scheduleUrgent, FALLBACK_POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        window.clearTimeout(urgentTimer);
        window.clearTimeout(sessionsTimer);
        window.clearInterval(poll);
        document.removeEventListener("visibilitychange", onVisible);
        clockChannel?.close();
      };
    }

    if (document.visibilityState === "visible") connect();
    else stale = true;
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      clockChannel?.close();
      disconnect();
    };
  }, [slug]);

  return null;
}
