"use client";

import { useEffect, useReducer, useState } from "react";
import type {
  AnnouncementsResponse,
  ClockResponse,
  LiveEventType,
  SessionsResponse,
} from "@hacktel/shared";

type DisplayFeed = SessionsResponse & AnnouncementsResponse & { clock: ClockResponse };

/** Safety net: if the stream never says anything (proxy ate it), still refresh now and then. */
const FALLBACK_POLL_MS = 60_000;
/** Bursts of frames become one request. */
const DEBOUNCE_MS = 150;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Unable to refresh ${path}`);
  return response.json() as Promise<T>;
}

export function useDisplayFeed(slug: string, initial: DisplayFeed) {
  const [feed, setFeed] = useState(initial);
  const [reconnecting, setReconnecting] = useState(false);
  const [localNow, setLocalNow] = useState(initial.clock.now);
  const [refreshCount, refresh] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const path = `/api/events/${encodeURIComponent(slug)}`;
    let request: AbortController | undefined;
    let source: EventSource | undefined;
    let debounce: number | undefined;
    let retry: number | undefined;
    let attempt = 0;
    let disposed = false;

    async function poll() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 10_000);

      try {
        const { signal } = controller;
        const [{ sessions }, { announcements }, clock] = await Promise.all([
          getJson<SessionsResponse>(`${path}/sessions`, signal),
          getJson<AnnouncementsResponse>(`${path}/announcements`, signal),
          getJson<ClockResponse>("/api/demo/clock", signal),
        ]);
        if (request !== controller || signal.aborted) return;
        setFeed({ sessions, announcements, clock });
        setLocalNow(clock.now);
        setReconnecting(false);
      } catch {
        if (request === controller) setReconnecting(true);
      } finally {
        window.clearTimeout(timeout);
        controller.abort();
      }
    }

    function schedule() {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => void poll(), DEBOUNCE_MS);
    }

    function connect() {
      if (disposed || typeof EventSource === "undefined") return;
      const next = new EventSource(`${path}/stream`);
      source = next;
      next.addEventListener("ready", () => {
        attempt = 0;
        setReconnecting(false);
      });
      for (const type of ["announcement", "sessions", "photos", "event", "clock", "reset"] satisfies LiveEventType[]) {
        next.addEventListener(type, schedule);
      }
      next.onerror = () => {
        if (disposed || next.readyState !== EventSource.CLOSED) return;
        next.close();
        setReconnecting(true);
        const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
        attempt += 1;
        retry = window.setTimeout(connect, wait);
      };
    }

    const offline = () => setReconnecting(true);
    const online = () => {
      void poll();
      if (!source) connect();
    };
    if (!navigator.onLine) offline();
    if (refreshCount > 0) void poll();
    connect();
    const interval = window.setInterval(() => void poll(), FALLBACK_POLL_MS);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);

    return () => {
      disposed = true;
      request?.abort();
      request = undefined;
      window.clearTimeout(debounce);
      window.clearTimeout(retry);
      window.clearInterval(interval);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      source?.close();
    };
  }, [slug, refreshCount]);

  useEffect(() => {
    if (feed.clock.overridden) return;
    const syncedTime = Date.parse(feed.clock.now);
    const syncedAt = performance.now();
    const tick = () => setLocalNow(new Date(syncedTime + performance.now() - syncedAt).toISOString());
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [feed.clock]);

  return {
    ...feed,
    now: feed.clock.overridden ? feed.clock.now : localNow,
    reconnecting,
    refresh,
  };
}
