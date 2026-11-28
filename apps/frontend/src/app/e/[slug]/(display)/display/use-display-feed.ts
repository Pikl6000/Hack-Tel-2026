"use client";

import { useEffect, useReducer, useState } from "react";
import type {
  AnnouncementsResponse,
  ClockResponse,
  SessionsResponse,
} from "@hacktel/shared";

type DisplayFeed = SessionsResponse & AnnouncementsResponse & { clock: ClockResponse };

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

    const offline = () => setReconnecting(true);
    if (!navigator.onLine) offline();
    if (refreshCount > 0) void poll();
    const interval = window.setInterval(poll, 15_000);
    window.addEventListener("offline", offline);
    window.addEventListener("online", poll);

    return () => {
      request?.abort();
      request = undefined;
      window.clearInterval(interval);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", poll);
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
