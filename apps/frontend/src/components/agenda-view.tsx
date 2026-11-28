"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CapacityBar } from "@/components/capacity-bar";
import { RegisterButton } from "@/components/register-button";
import { TimeRange, Time } from "@/components/tz";
import type { SessionWithStats } from "@hacktel/shared";
import type { RegistrationStatus, Room, Speaker, Track } from "@hacktel/shared";
import { groupBySlot } from "@hacktel/shared";
import { cn } from "@/lib/utils";

type Props = {
  slug: string;
  sessions: SessionWithStats[];
  rooms: Room[];
  tracks: Track[];
  speakers: Speaker[];
  myStatus: Record<string, RegistrationStatus>;
  loggedIn: boolean;
};

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  a.start < b.end && b.start < a.end;

export function AgendaView({ slug, sessions, rooms, tracks, speakers, myStatus, loggedIn }: Props) {
  const [track, setTrack] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const speakerById = useMemo(() => new Map(speakers.map((s) => [s.id, s])), [speakers]);
  const mine = sessions.filter((s) => myStatus[s.id]);

  const visible = sessions.filter(
    (s) =>
      (!track || s.trackId === track || s.plenary) &&
      (!mineOnly || myStatus[s.id] || (s.plenary && s.type !== "break")),
  );
  const slots = groupBySlot(visible);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <FilterChip active={!track} onClick={() => setTrack(null)}>
          All tracks
        </FilterChip>
        {tracks.map((t) => (
          <FilterChip key={t.id} active={track === t.id} onClick={() => setTrack(track === t.id ? null : t.id)} color={t.color}>
            {t.name}
          </FilterChip>
        ))}
        {loggedIn && (
          <FilterChip active={mineOnly} onClick={() => setMineOnly(!mineOnly)}>
            ★ My agenda
          </FilterChip>
        )}
      </div>

      <ol className="space-y-8">
        {slots.map(({ start, items }) => (
          <li key={start} className="grid gap-3 md:grid-cols-[5rem_1fr]">
            <div className="text-sm font-semibold text-muted-foreground md:pt-3">
              <Time iso={start} />
            </div>
            <div className={cn("grid gap-3", items.length > 1 && "sm:grid-cols-2 xl:grid-cols-4")}>
              {items.map((s) => {
                const tr = s.trackId ? trackById.get(s.trackId) : undefined;
                const room = roomById.get(s.roomId);
                const status = myStatus[s.id];
                const conflict = status ? undefined : mine.find((m) => m.id !== s.id && overlaps(m, s) && !m.plenary);
                const full = s.stats.going >= s.stats.capacity;

                if (s.type === "break") {
                  return (
                    <div key={s.id} className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{s.title}</span> · <TimeRange start={s.start} end={s.end} /> ·{" "}
                      {room?.name}
                    </div>
                  );
                }

                return (
                  <article
                    key={s.id}
                    className={cn(
                      "relative flex flex-col gap-3 overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-xs",
                      status && "ring-2 ring-primary/60",
                    )}
                  >
                    <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: tr?.color ?? "var(--muted)" }} aria-hidden />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="capitalize">{s.type}</Badge>
                      {tr && <Badge variant="secondary">{tr.name}</Badge>}
                      {s.plenary && <Badge>Everyone</Badge>}
                    </div>
                    <Link href={`/e/${slug}/sessions/${s.id}`} className="font-semibold leading-snug hover:underline">
                      {s.title}
                    </Link>
                    <div className="space-y-0.5 text-sm text-muted-foreground">
                      <p>
                        <TimeRange start={s.start} end={s.end} />
                      </p>
                      <p className="flex items-center gap-1">
                        <MapPin className="size-3.5" /> {room?.name}
                      </p>
                      {s.speakerIds.length > 0 && (
                        <p>{s.speakerIds.map((id) => speakerById.get(id)?.name).join(", ")}</p>
                      )}
                    </div>
                    {!s.plenary && (
                      <>
                        <CapacityBar stats={s.stats} />
                        {conflict && (
                          <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="size-3.5" /> Overlaps with “{conflict.title}”
                          </p>
                        )}
                        <div className="mt-auto">
                          <RegisterButton sessionId={s.id} status={status} loggedIn={loggedIn} slug={slug} full={full} />
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  color,
  children,
}: {
  active: boolean;
  onClick: () => void;
  color?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
      )}
    >
      {color && <span className="size-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}
