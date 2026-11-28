"use client";

import { formatTime, tzLabel } from "@hacktel/shared";
import { TimeRange, useTz } from "@/components/tz";

/** Keep a guest's local start time visible while the main time uses the event zone. */
export function SessionTime({ start, end }: { start: string; end: string }) {
  const { mode, localTz, eventTz } = useTz();
  return (
    <>
      <TimeRange start={start} end={end} />
      {mode === "event" && localTz && localTz !== eventTz && (
        <span className="mt-1 block text-xs font-normal text-tf-info-text">
          {formatTime(start, localTz)} your time · {tzLabel(localTz, new Date(start))}
        </span>
      )}
    </>
  );
}
