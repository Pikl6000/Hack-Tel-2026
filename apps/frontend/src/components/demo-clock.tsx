"use client";

import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

/** Presenter tool: jump the app clock to moments of the event day. */
export function DemoClock({ day, current, overridden }: { day: string; current: string; overridden: boolean }) {
  const router = useRouter();
  const presets = [
    { label: "A week before", at: shift(day, "08:00", -7) },
    { label: "08:30", at: `${day}T08:30:00+02:00` },
    { label: "10:40", at: `${day}T10:40:00+02:00` },
    { label: "13:20", at: `${day}T13:20:00+02:00` },
    { label: "15:40", at: `${day}T15:40:00+02:00` },
    { label: "Day after", at: shift(day, "10:00", 1) },
  ];

  async function set(at: string | null) {
    await fetch("/api/demo/clock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ at }) });
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed p-2 text-xs">
      <span className="flex items-center gap-1 px-1 font-medium text-muted-foreground">
        <Clock className="size-3.5" /> Demo clock
      </span>
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => set(p.at)}
          className={cn(
            "rounded-md px-2 py-1 hover:bg-muted",
            overridden && new Date(p.at).getTime() === new Date(current).getTime() && "bg-primary text-primary-foreground hover:bg-primary",
          )}
        >
          {p.label}
        </button>
      ))}
      <button type="button" onClick={() => set(null)} className={cn("rounded-md px-2 py-1 hover:bg-muted", !overridden && "bg-muted font-medium")}>
        Real time
      </button>
    </div>
  );
}

function shift(day: string, hhmm: string, days: number) {
  const d = new Date(`${day}T${hhmm}:00+02:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}
