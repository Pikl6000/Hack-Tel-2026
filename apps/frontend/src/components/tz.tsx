"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { formatRange, formatTime, tzLabel } from "@hacktel/shared";
import { cn } from "@/lib/utils";

type Mode = "event" | "local";
type Ctx = { mode: Mode; setMode: (m: Mode) => void; tz: string; eventTz: string; localTz: string | null };

const TzContext = createContext<Ctx | null>(null);
const KEY = "ba_tz_mode";

/**
 * International guests can switch all times between event time and their
 * own device time. Server renders event time; the switch happens after mount.
 */
export function TzProvider({ eventTz, children }: { eventTz: string; children: React.ReactNode }) {
  const [mode, setModeState] = useState<Mode>("event");
  const [localTz, setLocalTz] = useState<string | null>(null);

  useEffect(() => {
    setLocalTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    try {
      if (localStorage.getItem(KEY) === "local") setModeState("local");
    } catch {}
  }, []);

  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(KEY, m);
    } catch {}
  };

  const tz = mode === "local" && localTz ? localTz : eventTz;
  return <TzContext.Provider value={{ mode, setMode, tz, eventTz, localTz }}>{children}</TzContext.Provider>;
}

export function useTz() {
  const ctx = useContext(TzContext);
  if (!ctx) throw new Error("useTz must be used inside TzProvider");
  return ctx;
}

export function TimeRange({ start, end, className }: { start: string; end: string; className?: string }) {
  const { tz } = useTz();
  return <span className={cn("tabular-nums", className)}>{formatRange(start, end, tz)}</span>;
}

export function Time({ iso, className }: { iso: string; className?: string }) {
  const { tz } = useTz();
  return <span className={cn("tabular-nums", className)}>{formatTime(iso, tz)}</span>;
}

export function TzToggle({ at }: { at: string }) {
  const { mode, setMode, eventTz, localTz } = useTz();
  const d = new Date(at);
  const btn = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={cn(
        "rounded-md px-2 py-1 text-xs font-medium transition-colors",
        mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label="Time zone">
      {btn("event", `Event time · ${tzLabel(eventTz, d)}`)}
      {btn("local", `My time${localTz ? ` · ${tzLabel(localTz, d)}` : ""}`)}
    </div>
  );
}
