"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

/** Presenter tool: jump the app clock to moments of the event day. */
export function DemoClock({ day, current, overridden, timeZone = "Europe/Bratislava", onChange }: {
  day: string;
  current: string;
  overridden: boolean;
  timeZone?: string;
  onChange?: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const presets = useMemo(() => clockPresets(day, timeZone), [day, timeZone]);

  async function set(at: string | null) {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch("/api/demo/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error("Could not set the demo clock");
      if (onChange) onChange();
      else router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-[12px] border-[1.5px] border-dashed border-tf-line-strong bg-tf-surface p-2 text-[13px] font-semibold tabular-nums">
      <span className="tf-overline flex items-center gap-1 px-1">
        <Clock className="size-3.5" /> Demo clock
      </span>
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          disabled={pending}
          onClick={() => set(p.at)}
          className={cn(
            "min-h-9 rounded-[9px] px-2.5 text-tf-text-2 hover:bg-tf-sunken disabled:opacity-60",
            overridden && new Date(p.at).getTime() === new Date(current).getTime() && "bg-tf-text !text-tf-surface hover:bg-tf-text",
          )}
        >
          {p.label}
        </button>
      ))}
      <button type="button" disabled={pending} onClick={() => set(null)} className={cn("min-h-9 rounded-[9px] px-2.5 text-tf-text-2 hover:bg-tf-sunken disabled:opacity-60", !overridden && "bg-tf-text !text-tf-surface hover:bg-tf-text")}>
        Real time
      </button>
      {failed && <span role="status" className="px-1 text-tf-warning-text">Could not set the demo clock.</span>}
    </div>
  );
}

function clockPresets(day: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" });
  const offsetAt = (at: Date) =>
    formatter.formatToParts(at).find((part) => part.type === "timeZoneName")?.value.slice(3) || "Z";

  function atTime(time: string, shiftDays = 0) {
    const wallClock = new Date(`${day}T${time}:00Z`);
    wallClock.setUTCDate(wallClock.getUTCDate() + shiftDays);
    const local = wallClock.toISOString().slice(0, 19);
    // Resolve the offset at the resulting instant, including across DST changes.
    const estimate = new Date(local + offsetAt(wallClock));
    return local + offsetAt(estimate);
  }

  return [
    { label: "A week before", at: atTime("08:00", -7) },
    ...["08:30", "10:40", "13:20", "15:40"].map((time) => ({ label: time, at: atTime(time) })),
    { label: "Day after", at: atTime("10:00", 1) },
  ];
}
