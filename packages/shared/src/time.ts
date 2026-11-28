/** Time helpers. All session times are ISO strings with offset. */

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
}

/** "Wed 12 May 2027" (design-system date format). */
export function formatDate(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  })
    .format(new Date(iso))
    .replace(",", "");
}

export function formatRange(start: string, end: string, timeZone: string) {
  return `${formatTime(start, timeZone)}–${formatTime(end, timeZone)}`; // en dash, no spaces
}

export function minutesBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

export type EventPhase = "before" | "during" | "after";

export function eventPhase(event: { start: string; end: string }, now: Date): EventPhase {
  if (now < new Date(event.start)) return "before";
  if (now > new Date(event.end)) return "after";
  return "during";
}

/** Short offset label like "GMT+2" for a zone at a given instant. */
export function tzLabel(timeZone: string, at: Date = new Date()) {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

/** Human "in …" label: "8 min", "3 h 20 min", "12 days". */
export function formatIn(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.round(minutes / 1440);
  return `${d} day${d === 1 ? "" : "s"}`;
}
