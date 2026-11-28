import type { SessionWithStats } from "./types";

/** Sessions running at `now`, and the next group of sessions to start. */
export function getNowNext(sessions: SessionWithStats[], now: Date) {
  const t = now.getTime();
  const current = sessions.filter((s) => new Date(s.start).getTime() <= t && t < new Date(s.end).getTime());
  const upcoming = sessions
    .filter((s) => new Date(s.start).getTime() > t)
    .sort((a, b) => a.start.localeCompare(b.start));
  const nextStart = upcoming[0]?.start;
  const next = nextStart ? upcoming.filter((s) => s.start === nextStart) : [];
  return { current, next };
}

/** The first future session in each room, regardless of the next global slot. */
export function getNextByRoom<T extends { roomId: string; start: string }>(sessions: readonly T[], now: Date) {
  const next = new Map<string, T>();
  for (const session of sessions) {
    const start = Date.parse(session.start);
    const earlier = next.get(session.roomId);
    if (start > now.getTime() && (!earlier || start < Date.parse(earlier.start))) {
      next.set(session.roomId, session);
    }
  }
  return next;
}

/** Group sessions into time slots (same start time) for the agenda view. */
export function groupBySlot<T extends { start: string }>(sessions: T[]) {
  const map = new Map<string, T[]>();
  for (const s of sessions) {
    const list = map.get(s.start) ?? [];
    list.push(s);
    map.set(s.start, list);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([start, items]) => ({ start, items }));
}
