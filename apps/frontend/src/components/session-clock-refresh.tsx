"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ClockResponse } from "@hacktel/shared";

export function SessionClockRefresh({ startsAt, endsAt, renderedAt }: {
  startsAt: number;
  endsAt: number;
  renderedAt: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function checkClock() {
      try {
        if (document.visibilityState !== "visible") return;
        const res = await fetch("/api/demo/clock", { cache: "no-store", signal: controller.signal });
        if (!res.ok || controller.signal.aborted) return;

        const { now }: ClockResponse = await res.json();
        const current = Date.parse(now);
        const crossedStart = (current >= startsAt) !== (renderedAt >= startsAt);
        const crossedEnd = (current >= endsAt) !== (renderedAt >= endsAt);
        if (!controller.signal.aborted && (crossedStart || crossedEnd)) router.refresh();
      } catch {
        // Retry temporary failures on the next poll.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(checkClock, 5000);
      }
    }

    void checkClock();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [startsAt, endsAt, renderedAt, router]);

  return null;
}
