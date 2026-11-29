/** Time helpers. All session times are ISO strings with offset. */

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
}

/** "Wed 12 May 2027" (design-system date format); Slovak: "st 12. mája 2027". */
export function formatDate(iso: string, timeZone: string, locale: "en" | "sk" = "en") {
  return new Intl.DateTimeFormat(locale === "sk" ? "sk-SK" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: locale === "sk" ? "long" : "short",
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

/** Human "in …" label: "8 min", "3 h 20 min", "12 days" (Slovak: "12 dní", "3 dni", "1 deň"). */
export function formatIn(minutes: number, locale: "en" | "sk" = "en") {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.round(minutes / 1440);
  if (locale === "sk") return `${d} ${d === 1 ? "deň" : d >= 2 && d <= 4 ? "dni" : "dní"}`;
  return `${d} day${d === 1 ? "" : "s"}`;
}

/** Offset of a zone at an instant in minutes (e.g. 120 for CEST). */
function offsetMinutes(timeZone: string, at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/**
 * Wall-clock date + time in a zone → ISO string with that zone's offset,
 * e.g. ("2027-05-12", "09:00", "Europe/Bratislava") → "2027-05-12T09:00:00+02:00".
 */
export function zonedToIso(date: string, time: string, timeZone: string) {
  const naive = Date.parse(`${date}T${time}:00Z`);
  // Two passes settle the offset around DST changes.
  let offset = offsetMinutes(timeZone, new Date(naive));
  offset = offsetMinutes(timeZone, new Date(naive - offset * 60000));
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${date}T${time}:00${sign}${hh}:${mm}`;
}

/** ISO instant → wall-clock { date: "YYYY-MM-DD", time: "HH:mm" } in a zone (for form inputs). */
export function isoToZoned(iso: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export const DEFAULT_PHOTO_RETENTION_DAYS = 14;

/**
 * ISO timestamp until which an event's photos stay available (`event.end + photoRetentionDays`).
 * Shifts calendar days in the event's time zone when known so the wall-clock hour stays stable across DST.
 */
export function photosAvailableUntil(event: { end: string; timezone?: string; photoRetentionDays?: number }): string {
  const days = event.photoRetentionDays ?? DEFAULT_PHOTO_RETENTION_DAYS;
  if (event.timezone) {
    try {
      const { date, time } = isoToZoned(event.end, event.timezone);
      const d = new Date(`${date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return zonedToIso(d.toISOString().slice(0, 10), time, event.timezone);
    } catch {
      /* fall back to 24h multiples if timezone or end string is non-standard */
    }
  }
  return new Date(Date.parse(event.end) + days * 86_400_000).toISOString();
}

/** True once `now` is past `photosAvailableUntil(event)` (pass `getNow(c).now` so the demo clock works). */
export function arePhotosExpired(event: { end: string; timezone?: string; photoRetentionDays?: number }, now: Date): boolean {
  const until = Date.parse(photosAvailableUntil(event));
  return Number.isFinite(until) && now.getTime() > until;
}

