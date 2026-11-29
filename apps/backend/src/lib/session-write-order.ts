/**
 * Order of session writes for "Apply changes" of the event edit chat (#97).
 *
 * The database refuses every single session write whose room and time overlap
 * another session (`sessions_no_room_overlap`, half-open [start, end)). The
 * final programme is already free of conflicts (`checkDraft`), but moving A into
 * B's old slot fails until B has moved. This plans the order in memory before
 * anything is written, so a programme that cannot be saved is refused before
 * the first write (nothing deleted, nothing half saved).
 */

export type SlotWrite = { id: string; roomId: string; start: string; end: string };

const overlaps = (a: SlotWrite, b: SlotWrite) =>
  a.roomId === b.roomId && Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end);

/**
 * `saved`: the sessions as they are now; `removed`: ids deleted before the writes;
 * `writes`: updated (same id) and new sessions. Returns the writes in a safe order,
 * or null when there is none (e.g. two sessions swap their slots in one room).
 */
export function planSessionWrites(saved: SlotWrite[], removed: Set<string>, writes: SlotWrite[]): SlotWrite[] | null {
  const state = new Map(saved.filter((s) => !removed.has(s.id)).map((s) => [s.id, s]));
  const order: SlotWrite[] = [];
  let pending = writes;
  while (pending.length) {
    const blocked: SlotWrite[] = [];
    for (const w of pending) {
      const clash = [...state.values()].some((other) => other.id !== w.id && overlaps(w, other));
      if (clash) blocked.push(w);
      else {
        state.set(w.id, w);
        order.push(w);
      }
    }
    if (blocked.length === pending.length) return null;
    pending = blocked;
  }
  return order;
}
