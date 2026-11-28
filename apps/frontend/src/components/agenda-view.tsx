"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Globe } from "lucide-react";
import { EmptyState } from "@/components/tf/empty-state";
import { SessionCard } from "@/components/tf/session-card";
import { trackKey } from "@/components/tf/track";
import { TimeRange, Time, TzToggle, useTz } from "@/components/tz";
import type { SessionWithStats, RegistrationStatus, Room, Speaker, Track } from "@hacktel/shared";
import { formatTime, groupBySlot, tzLabel } from "@hacktel/shared";
import { cn } from "@/lib/utils";
import styles from "@/components/agenda/agenda.module.css";

type Props = {
  slug: string;
  sessions: SessionWithStats[];
  rooms: Room[];
  tracks: Track[];
  speakers: Speaker[];
  myStatus: Record<string, RegistrationStatus>;
  loggedIn: boolean;
  /** Header context line, e.g. "Wed 12 May 2027 · Danube Hall". */
  context: string;
  eventStart: string;
};

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  a.start < b.end && b.start < a.end;

export function AgendaView({ slug, sessions, rooms, tracks, speakers, myStatus, loggedIn, context, eventStart }: Props) {
  const [track, setTrack] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const { mode, eventTz, localTz } = useTz();
  const differentZone = localTz && localTz !== eventTz;
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const speakerById = useMemo(() => new Map(speakers.map((s) => [s.id, s])), [speakers]);
  const mine = sessions.filter((s) => myStatus[s.id]);
  const breakoutStarts = groupBySlot(sessions.filter((s) => !s.plenary)).map((slot) => slot.start);
  const visible = sessions.filter(
    (s) => (!track || s.trackId === track || s.plenary) &&
      (!mineOnly || myStatus[s.id] || (s.plenary && s.type !== "break")),
  );
  const slots = groupBySlot(visible);

  return (
    <>
      <header className={styles.header}>
        <div className="tf-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-[32px] leading-tight font-extrabold tracking-tight min-[900px]:text-[40px]">Agenda</h1>
              <p className="text-sm text-tf-text-3 min-[900px]:text-[15px]">
                {context} · {tracks.length} tracks, {sessions.filter((s) => !s.plenary).length} breakouts
              </p>
            </div>
            <TzToggle at={eventStart} className="w-full min-[900px]:w-auto" />
          </div>
          <div className={cn("tf-chips", styles.filters)} role="group" aria-label="Filter agenda">
            {loggedIn && (
              <button type="button" className="tf-chip tf-chip--mine" aria-pressed={mineOnly} onClick={() => setMineOnly(!mineOnly)}>
                ★ My agenda · {mine.length}
              </button>
            )}
            <button type="button" className="tf-chip" aria-pressed={!track} onClick={() => setTrack(null)}>All tracks</button>
            {tracks.map((t) => (
              <button key={t.id} type="button" className="tf-chip" data-track={trackKey(t.id)} aria-pressed={track === t.id} onClick={() => setTrack(track === t.id ? null : t.id)}>
                <span className="tf-chip__dot" aria-hidden />{t.name}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className={styles.content}>
        <div className="tf-container">
          {differentZone && mode === "local" && (
            <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-tf-info-bg p-3 text-sm text-tf-info-text">
              <Globe className="size-4 shrink-0" aria-hidden />
              Showing times in {localTz.replaceAll("_", " ")} · {tzLabel(localTz, new Date(sessions[0]?.start ?? Date.now()))}. On site, times use {eventTz}.
            </p>
          )}
          {!slots.length && <EmptyState icon={<CalendarDays />} title="No sessions match your filters">Choose another track or turn off My agenda to see more sessions.</EmptyState>}
          <ol className={styles.timeline}>
            {slots.map(({ start, items }) => {
              const end = items.reduce((latest, s) => s.end > latest ? s.end : latest, items[0].end);
              const plenary = items.every((s) => s.plenary);
              const breaks = items.every((s) => s.type === "break");
              const index = breakoutStarts.indexOf(start);
              return (
                <li key={start} className={styles.slot}>
                  {!breaks && (
                    <div className="tf-slot">
                      <div>
                        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                          <Time iso={start} className="tf-slot__time" />
                          <span className="tf-slot__end">– <Time iso={end} /></span>
                        </div>
                        {differentZone && mode === "event" && <span className="tf-slot__local">{formatTime(start, localTz)} your time · {tzLabel(localTz, new Date(start))}</span>}
                      </div>
                      <span className="tf-slot__rule" aria-hidden />
                      <span className="tf-slot__label">
                        {plenary ? "Everyone together" : `Breakout ${index + 1}`}
                        <span className="tf-slot__meta">{plenary ? "No registration needed" : `${items.length} ${items.length === 1 ? "session" : "sessions"} in parallel`}</span>
                      </span>
                    </div>
                  )}
                  <div className={breaks ? "space-y-3" : plenary ? styles.plenary : cn(styles.cards, items.length === 1 && styles.single)} data-theme={plenary && !breaks ? "dark" : undefined}>
                    {items.map((s) => {
                      const room = roomById.get(s.roomId);
                      if (s.type === "break") return (
                        <div key={s.id} className={cn("tf-break", styles.break)}>
                          <strong><TimeRange start={s.start} end={s.end} /></strong>
                          <span className="flex-1">{s.title}</span>
                          <span className="text-xs">{room?.name}{room?.floor && ` · ${room.floor}`}</span>
                        </div>
                      );
                      const conflict = myStatus[s.id] ? undefined : mine.find((m) => m.id !== s.id && overlaps(m, s) && !m.plenary);
                      return <SessionCard key={s.id} slug={slug} session={s} room={room} track={s.trackId ? trackById.get(s.trackId) : undefined} speakers={s.speakerIds.flatMap((id) => speakerById.get(id) ?? [])} status={myStatus[s.id]} loggedIn={loggedIn} conflict={!s.plenary ? conflict?.title : undefined} />;
                    })}
                  </div>
                  {!plenary && items.length > 1 && <p className="text-center text-xs text-tf-text-3 min-[900px]:hidden">Swipe for parallel sessions</p>}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </>
  );
}
