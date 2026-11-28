import type { EventConfig, Room, Session } from "@hacktel/shared";

/**
 * iCalendar (.ics) generation — works for everyone, including external guests
 * without a Microsoft 365 account (Outlook, Google Calendar, Apple Calendar).
 */

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Fold lines to 75 octets as required by RFC 5545. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(opts: {
  calendarName: string;
  event: EventConfig;
  sessions: Session[];
  rooms: Room[];
  baseUrl: string;
}) {
  const roomName = new Map(opts.rooms.map((r) => [r.id, r.name]));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Beyond the Agenda//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(opts.calendarName)}`,
    "X-PUBLISHED-TTL:PT15M",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
  ];
  const stamp = utc(new Date().toISOString());
  for (const s of opts.sessions) {
    const url = `${opts.baseUrl}/e/${opts.event.slug}/sessions/${s.id}`;
    const location = `${roomName.get(s.roomId) ?? ""}, ${opts.event.venue.name}, ${opts.event.venue.address}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${s.id}@${opts.event.slug}.beyond-agenda`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(s.start)}`,
      `DTEND:${utc(s.end)}`,
      `SUMMARY:${esc(`${s.title} · ${opts.event.name}`)}`,
      `LOCATION:${esc(location)}`,
      `DESCRIPTION:${esc(`${s.description}\n\n${url}${s.teamsJoinUrl ? `\nJoin online: ${s.teamsJoinUrl}` : ""}`)}`,
      `URL:${url}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT10M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(s.title)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function icsResponse(body: string, filename: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
