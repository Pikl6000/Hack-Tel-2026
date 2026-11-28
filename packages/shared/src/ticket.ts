export type ParsedTicketCode =
  | { kind: "ticket"; eventSlug: string; attendeeId: string }
  | { kind: "email"; email: string }
  | { kind: "attendeeId"; attendeeId: string }
  | { kind: "invalid" };

/** Canonical QR payload printed on an attendee's ticket in My day. */
export function formatTicketCode(eventSlug: string, attendeeId: string): string {
  return `TF:${eventSlug}:${attendeeId}`;
}

/**
 * Parses a scanned QR payload or manual check-in entry:
 * - `TF:<eventSlug>:<attendeeId>` (case-insensitive `TF:` prefix)
 * - e-mail address (contains `@`)
 * - bare attendee ID (e.g. `a-2` or `A-2`)
 */
export function parseTicketCode(raw: string): ParsedTicketCode {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "invalid" };

  if (/^tf:/i.test(trimmed)) {
    const match = /^tf:([^:\s]+):([^:\s]+)$/i.exec(trimmed);
    if (!match) return { kind: "invalid" };
    return { kind: "ticket", eventSlug: match[1], attendeeId: match[2] };
  }

  if (trimmed.includes("@")) {
    return { kind: "email", email: trimmed };
  }

  return { kind: "attendeeId", attendeeId: trimmed };
}
