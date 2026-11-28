"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Plus, Search } from "lucide-react";
import { type SessionWithStats, formatDate, formatRange, timesOverlap } from "@hacktel/shared";
import { RoomDialog, SpeakerDialog, TrackDialog } from "./catalog-dialogs";
import { type ProgramData, SessionDialog, sessionTypeLabel } from "./session-dialog";
import { inputClass } from "./fields";

type Tab = "sessions" | "rooms" | "tracks" | "speakers";
const TABS: { id: Tab; label: string }[] = [
  { id: "sessions", label: "Sessions" },
  { id: "rooms", label: "Rooms" },
  { id: "tracks", label: "Tracks" },
  { id: "speakers", label: "Speakers" },
];

/** `editing` = null: dialog closed, "new": create, otherwise the id being edited. */
type Editing = { tab: Tab; id: string } | null;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Program editor for one event (rooms, tracks, speakers, sessions). Used by the
 * platform admin and by the event's organizers; the API checks who may write.
 */
export function ProgramEditor({
  slug,
  program,
  initialTab,
  startNewRoom = false,
}: {
  slug: string;
  program: ProgramData;
  /** Tab to open first; ignored while the event has no rooms (Rooms comes first). */
  initialTab?: string;
  /** Open the new-room dialog immediately (used by the setup checklist). */
  startNewRoom?: boolean;
}) {
  const { event, rooms, tracks, speakers, sessions } = program;
  const tz = event.timezone;
  const isTab = (value: string | undefined): value is Tab => TABS.some((t) => t.id === value);
  // A new event has no rooms yet, so start on Rooms instead of a blocked "Add session".
  const firstTab: Tab = rooms.length === 0 ? "rooms" : isTab(initialTab) ? initialTab : "sessions";
  const [tab, setTab] = useState<Tab>(firstTab);
  const [editing, setEditing] = useState<Editing>(startNewRoom && firstTab === "rooms" ? { tab: "rooms", id: "new" } : null);
  const [query, setQuery] = useState("");
  const [roomFilter, setRoomFilter] = useState("");

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const speakerById = useMemo(() => new Map(speakers.map((s) => [s.id, s])), [speakers]);

  // Existing collisions (e.g. from imported data) are flagged in the list.
  const clashing = useMemo(() => {
    const ids = new Set<string>();
    for (const a of sessions)
      for (const b of sessions) if (a.id < b.id && a.roomId === b.roomId && timesOverlap(a, b)) ids.add(a.id).add(b.id);
    return ids;
  }, [sessions]);

  const usage = useMemo(() => {
    const by = (pick: (s: SessionWithStats) => string[]) => {
      const m = new Map<string, number>();
      for (const s of sessions) for (const k of pick(s)) m.set(k, (m.get(k) ?? 0) + 1);
      return m;
    };
    return {
      rooms: by((s) => [s.roomId]),
      tracks: by((s) => (s.trackId ? [s.trackId] : [])),
      speakers: by((s) => s.speakerIds),
    };
  }, [sessions]);

  const visibleSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter(
      (s) =>
        (!roomFilter || s.roomId === roomFilter) &&
        (!q ||
          s.title.toLowerCase().includes(q) ||
          s.speakerIds.some((id) => speakerById.get(id)?.name.toLowerCase().includes(q))),
    );
  }, [sessions, query, roomFilter, speakerById]);

  const multiDay = formatDate(event.start, tz) !== formatDate(event.end, tz);
  const byDay = useMemo(() => {
    const groups = new Map<string, SessionWithStats[]>();
    for (const s of visibleSessions) {
      const day = formatDate(s.start, tz);
      groups.set(day, [...(groups.get(day) ?? []), s]);
    }
    return [...groups];
  }, [visibleSessions, tz]);

  const open = (t: Tab, id = "new") => setEditing({ tab: t, id });
  const close = (o: boolean) => !o && setEditing(null);
  const editingId = editing?.id === "new" ? null : editing?.id;
  const addLabel = { sessions: "Add session", rooms: "Add room", tracks: "Add track", speakers: "Add speaker" }[tab];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="tf-seg tf-seg--block min-[640px]:w-auto" role="tablist" aria-label="Program parts">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className="!px-2 min-[480px]:!px-4"
            >
              {t.label}{" "}
              <span className="hidden font-semibold text-tf-text-3 tabular-nums min-[480px]:inline">
                {{ sessions: sessions.length, rooms: rooms.length, tracks: tracks.length, speakers: speakers.length }[t.id]}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="tf-btn tf-btn--primary w-full min-[640px]:w-auto"
          onClick={() => open(tab)}
          disabled={tab === "sessions" && rooms.length === 0}
          aria-describedby={tab === "sessions" && rooms.length === 0 ? "no-rooms-hint" : undefined}
        >
          <Plus aria-hidden /> {addLabel}
        </button>
      </div>

      <section id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
        {tab === "sessions" && (
          <>
            {rooms.length === 0 && (
              <div id="no-rooms-hint" className="tf-conflict flex-wrap items-center" role="status">
                <AlertTriangle aria-hidden />
                <span className="min-w-0 flex-1">Sessions are scheduled in rooms. Add a room first, then you can schedule sessions.</span>
                <button
                  type="button"
                  className="tf-btn tf-btn--quiet w-full min-[480px]:w-auto"
                  onClick={() => {
                    setTab("rooms");
                    open("rooms");
                  }}
                >
                  <Plus aria-hidden className="mt-0 text-current" /> Add a room
                </button>
              </div>
            )}
            {clashing.size > 0 && (
              <p className="tf-conflict" role="status">
                <AlertTriangle aria-hidden />
                <span>{count(clashing.size, "session")} share a room at the same time. Open them to fix the schedule.</span>
              </p>
            )}
            {sessions.length > 0 && (
              <div className="flex flex-wrap gap-3">
                <div className="relative min-w-0 flex-[2_1_240px]">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-tf-text-3" aria-hidden />
                  <input
                    type="search"
                    aria-label="Search sessions by title or speaker"
                    placeholder="Search title or speaker"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className={`${inputClass} pl-10`}
                  />
                </div>
                <select aria-label="Filter by room" value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)} className={`${inputClass} flex-[1_1_160px]`}>
                  <option value="">All rooms</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {sessions.length === 0 ? (
              <Empty>
                {rooms.length === 0
                  ? "No sessions yet. Once you add a room, you can schedule sessions here."
                  : "No sessions yet. Add the first one to build the agenda."}
              </Empty>
            ) : visibleSessions.length === 0 ? (
              <Empty>No session matches the filter.</Empty>
            ) : (
              byDay.map(([day, list]) => (
                <div key={day} className="flex flex-col gap-2">
                  {multiDay && <h3 className="tf-overline">{day}</h3>}
                  <ul className="flex flex-col divide-y divide-tf-line rounded-[16px] border border-tf-line">
                    {list.map((s) => {
                      const track = s.trackId ? trackById.get(s.trackId) : undefined;
                      const names = s.speakerIds.map((id) => speakerById.get(id)?.name).filter(Boolean);
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => open("sessions", s.id)}
                            className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-tf-surface-2 focus-visible:bg-tf-surface-2"
                          >
                            <span className="flex min-w-0 flex-1 flex-col gap-1 min-[640px]:flex-row min-[640px]:gap-3">
                            <span className="shrink-0 text-[13px] font-semibold text-tf-text-2 tabular-nums min-[640px]:w-[92px] min-[640px]:pt-0.5">
                              {formatRange(s.start, s.end, tz)}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="text-[15px] leading-5 font-semibold">{s.title}</span>
                                {clashing.has(s.id) && <span className="tf-badge tf-badge--wait">Room clash</span>}
                              </span>
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-tf-text-3">
                                <span>{roomById.get(s.roomId)?.name ?? "No room"}</span>
                                <span aria-hidden>·</span>
                                <span>{sessionTypeLabel(s.type)}</span>
                                {s.plenary && (
                                  <>
                                    <span aria-hidden>·</span>
                                    <span>Plenary</span>
                                  </>
                                )}
                                {!s.plenary && (
                                  <>
                                    <span aria-hidden>·</span>
                                    <span className="tabular-nums">{s.stats.going}/{s.stats.capacity} booked</span>
                                  </>
                                )}
                                {track && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span aria-hidden>·</span>
                                    <span className="size-2.5 rounded-full" style={{ background: track.color }} aria-hidden />
                                    {track.name}
                                  </span>
                                )}
                              </span>
                              {names.length > 0 && <span className="truncate text-[13px] text-tf-text-2">{names.join(", ")}</span>}
                            </span>
                            </span>
                            <ChevronRight className="mt-0.5 size-5 shrink-0 text-tf-text-3" aria-hidden />
                            <span className="sr-only">Edit</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </>
        )}

        {tab === "rooms" && (
          <ItemList
            empty="No rooms yet. Rooms hold sessions and set their default seat limit."
            items={rooms.map((r) => ({
              id: r.id,
              title: r.name,
              sub: [r.floor, `${r.capacity} seats`, count(usage.rooms.get(r.id) ?? 0, "session")].filter(Boolean).join(" · "),
            }))}
            onOpen={(id) => open("rooms", id)}
          />
        )}
        {tab === "tracks" && (
          <ItemList
            empty="No tracks yet. Tracks are optional topics that attendees can filter by."
            items={tracks.map((t) => ({
              id: t.id,
              title: t.name,
              sub: count(usage.tracks.get(t.id) ?? 0, "session"),
              color: t.color,
            }))}
            onOpen={(id) => open("tracks", id)}
          />
        )}
        {tab === "speakers" && (
          <ItemList
            empty="No speakers yet."
            items={[...speakers]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => ({
                id: s.id,
                title: s.name,
                sub: [[s.title, s.company].filter(Boolean).join(", "), count(usage.speakers.get(s.id) ?? 0, "session")].filter(Boolean).join(" · "),
              }))}
            onOpen={(id) => open("speakers", id)}
          />
        )}
      </section>

      {editing?.tab === "sessions" && (
        <SessionDialog
          key={editing.id}
          slug={slug}
          program={program}
          session={editingId ? sessions.find((s) => s.id === editingId) : null}
          open
          onOpenChange={close}
        />
      )}
      {editing?.tab === "rooms" && (
        <RoomDialog
          key={editing.id}
          slug={slug}
          item={editingId ? roomById.get(editingId) : null}
          usage={editingId ? (usage.rooms.get(editingId) ?? 0) : 0}
          open
          onOpenChange={close}
        />
      )}
      {editing?.tab === "tracks" && (
        <TrackDialog
          key={editing.id}
          slug={slug}
          item={editingId ? trackById.get(editingId) : null}
          usage={editingId ? (usage.tracks.get(editingId) ?? 0) : 0}
          open
          onOpenChange={close}
        />
      )}
      {editing?.tab === "speakers" && (
        <SpeakerDialog
          key={editing.id}
          slug={slug}
          item={editingId ? speakerById.get(editingId) : null}
          usage={editingId ? (usage.speakers.get(editingId) ?? 0) : 0}
          open
          onOpenChange={close}
        />
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[16px] border border-dashed border-tf-line-strong p-6 text-center text-[14px] text-tf-text-2">{children}</div>;
}

function ItemList({
  items,
  empty,
  onOpen,
}: {
  items: { id: string; title: string; sub: string; color?: string }[];
  empty: string;
  onOpen: (id: string) => void;
}) {
  if (items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="flex flex-col divide-y divide-tf-line rounded-[16px] border border-tf-line">
      {items.map((it) => (
        <li key={it.id}>
          <button
            type="button"
            onClick={() => onOpen(it.id)}
            className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-tf-surface-2 focus-visible:bg-tf-surface-2"
          >
            {it.color && <span className="size-3.5 shrink-0 rounded-full" style={{ background: it.color }} aria-hidden />}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-semibold">{it.title}</span>
              <span className="truncate text-[13px] text-tf-text-3">{it.sub}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-tf-text-3" aria-hidden />
            <span className="sr-only">Edit</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
