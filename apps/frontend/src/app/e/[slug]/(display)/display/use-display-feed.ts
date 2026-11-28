"use client";

import { useEffect, useReducer, useState } from "react";
import type {
  AnnouncementsResponse,
  ClockResponse,
  LiveEventType,
  SessionsResponse,
} from "@hacktel/shared";
import { DEMO_CLOCK_CHANNEL } from "@/components/demo-clock";

type DisplayFeed = SessionsResponse & AnnouncementsResponse & { clock: ClockResponse };

/** Safety net: if the stream never says anything (proxy ate it), still refresh now and then. */
const FALLBACK_POLL_MS = 60_000;
/** Urgent frames coalesce into one immediate request; seat/check-in bursts throttle to 4 s. */
const DEBOUNCE_MS = 150;
const SESSIONS_THROTTLE_MS = 4_000;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

const URGENT_EVENTS = ["announcement", "photos", "event", "reset"] satisfies Exclude<LiveEventType, "sessions">[];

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
    let urgentTimer: number | undefined;
    let sessionsTimer: number | undefined;
    let retry: number | undefined;
    let clockChannel: BroadcastChannel | undefined;
    let attempt = 0;
    let connectedOnce = false;
    let disposed = false;
    let lastPollAt = 0;

    async function poll() {
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      urgentTimer = undefined;
      sessionsTimer = undefined;
      lastPollAt = Date.now();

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

    function scheduleUrgent() {
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      sessionsTimer = undefined;
      urgentTimer = window.setTimeout(() => void poll(), DEBOUNCE_MS);
    }

    function scheduleSessions() {
      if (urgentTimer !== undefined || sessionsTimer !== undefined) return;
      const wait = Math.max(DEBOUNCE_MS, SESSIONS_THROTTLE_MS - (Date.now() - lastPollAt));
      sessionsTimer = window.setTimeout(() => void poll(), wait);
    }

    function connect() {
      if (disposed || source || typeof EventSource === "undefined") return;
      const next = new EventSource(`${path}/stream`);
      source = next;
      next.addEventListener("ready", () => {
        attempt = 0;
        setReconnecting(false);
        // Catch up missed changes after a Wi-Fi blip or backend restart.
        if (connectedOnce) void poll();
        connectedOnce = true;
      });
      for (const type of URGENT_EVENTS) {
        next.addEventListener(type, scheduleUrgent);
      }
      next.addEventListener("sessions" satisfies LiveEventType, scheduleSessions);
      next.onerror = () => {
        if (disposed || next.readyState !== EventSource.CLOSED) return;
        next.close();
        if (source === next) source = undefined;
        setReconnecting(true);
        const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
        attempt += 1;
        retry = window.setTimeout(connect, wait);
      };
    }

    if (typeof BroadcastChannel !== "undefined") {
      try {
        clockChannel = new BroadcastChannel(DEMO_CLOCK_CHANNEL);
        clockChannel.onmessage = scheduleUrgent;
      } catch {
        clockChannel = undefined;
      }
    }

    const offline = () => setReconnecting(true);
    const online = () => {
      void poll();
      if (!source || source.readyState === EventSource.CLOSED) {
        if (source) {
          source.close();
          source = undefined;
        }
        window.clearTimeout(retry);
        attempt = 0;
        connect();
      }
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
      window.clearTimeout(urgentTimer);
      window.clearTimeout(sessionsTimer);
      window.clearTimeout(retry);
      window.clearInterval(interval);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      clockChannel?.close();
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
