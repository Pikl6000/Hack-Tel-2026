"use client";

import { formatTime, tzLabel } from "@hacktel/shared";
import { TimeRange, useTz } from "@/components/tz";
import { useT } from "@/components/i18n";

/** Keep a guest's local start time visible while the main time uses the event zone. */
export function SessionTime({ start, end }: { start: string; end: string }) {
  const { mode, localTz, eventTz } = useTz();
  const { t } = useT();
  return (
    <>
      <TimeRange start={start} end={end} />
      {mode === "event" && localTz && localTz !== eventTz && (
        <span className="mt-1 block text-xs font-normal text-tf-info-text">
          {t("session.yourTime", { time: formatTime(start, localTz), label: tzLabel(localTz, new Date(start)) })}
        </span>
      )}
    </>
  );
}
