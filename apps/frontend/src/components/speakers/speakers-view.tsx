"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search, Users, X } from "lucide-react";
import { useT } from "@/components/i18n";
import { EmptyState } from "@/components/tf/empty-state";
import { initials, trackKey } from "@/components/tf/track";
import { TimeRange } from "@/components/tz";
import { cn } from "@/lib/utils";
import type { Session, Speaker, Track } from "@hacktel/shared";

type Props = {
  slug: string;
  speakers: Speaker[];
  sessions: Pick<Session, "id" | "title" | "start" | "end" | "trackId" | "speakerIds">[];
  tracks: Track[];
};

/** Speakers list page: search, track chips, wrapping grid of speaker cards. */
export function SpeakersView({ slug, speakers, sessions, tracks }: Props) {
  const [q, setQ] = useState("");
  // `tx`, not `t`: this component already uses `t` for tracks in its loops.
  const { t: tx, tn } = useT();
  const [track, setTrack] = useState<string | null>(null);

  const bySpeaker = useMemo(() => {
    const m = new Map<string, Props["sessions"]>();
    for (const s of [...sessions].sort((a, b) => a.start.localeCompare(b.start)))
      for (const id of s.speakerIds) m.set(id, [...(m.get(id) ?? []), s]);
    return m;
  }, [sessions]);

  const needle = q.trim().toLowerCase();
  const visible = speakers.filter((p) => {
    const own = bySpeaker.get(p.id) ?? [];
    if (track && !own.some((s) => s.trackId === track)) return false;
    if (!needle) return true;
    return [p.name, p.company, p.title, p.country, ...own.map((s) => s.title)].some((v) => v.toLowerCase().includes(needle));
  });

  return (
    <>
      <header className="border-b border-tf-line bg-tf-surface">
        <div className="tf-container flex flex-col gap-4 py-6 min-[900px]:py-8">
          <div>
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[40px] min-[900px]:leading-[46px]">
              {tx("speakers.title")}
            </h1>
            <p className="mt-1 text-[13px] font-medium text-tf-text-3">
              {tn("speakers.count", speakers.length)} · {tn("agenda.tracks", tracks.length)}
            </p>
          </div>
          <div className="relative max-w-[480px]">
            <label htmlFor="speaker-search" className="sr-only">
              {tx("speakers.search")}
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-tf-text-3" aria-hidden />
            <input
              id="speaker-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx("speakers.search")}
              className="h-12 w-full rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface pr-11 pl-11 text-[15px] text-tf-text placeholder:text-tf-text-3 focus-visible:border-tf-text"
            />
            {q && (
              <button
                type="button"
                aria-label={tx("speakers.clear")}
                onClick={() => setQ("")}
                className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center text-tf-text-3"
              >
                <X className="size-[18px]" />
              </button>
            )}
          </div>
          <div className="tf-chips -mx-4 px-4 pb-1 min-[900px]:mx-0 min-[900px]:flex-wrap min-[900px]:px-0" role="group" aria-label={tx("speakers.filter")}>
            <button type="button" className="tf-chip" aria-pressed={!track} onClick={() => setTrack(null)}>
              {tx("agenda.allTracks")}
            </button>
            {tracks.map((t) => (
              <button
                key={t.id}
                type="button"
                className="tf-chip"
                data-track={trackKey(t.id)}
                aria-pressed={track === t.id}
                onClick={() => setTrack(track === t.id ? null : t.id)}
              >
                <span className="tf-chip__dot" aria-hidden />
                {t.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="tf-container py-6 min-[900px]:py-10">
        {visible.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={tx("speakers.none")}
            action={
              <button
                type="button"
                className="tf-btn tf-btn--quiet"
                onClick={() => {
                  setQ("");
                  setTrack(null);
                }}
              >
                {tx("speakers.clearFilters")}
              </button>
            }
          >
            {tx("speakers.noneText")}
          </EmptyState>
        ) : (
          <ul className="flex flex-wrap gap-4">
            {visible.map((p) => {
              const own = bySpeaker.get(p.id) ?? [];
              const main = trackKey(own[0]?.trackId);
              return (
                <li key={p.id} className="tf-card flex min-w-0 flex-[1_1_280px] flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      data-track={main}
                      className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-tf-track-tint text-lg font-bold text-tf-track-text"
                    >
                      {p.photoUrl ? (
                        <Image src={p.photoUrl} alt="" width={56} height={56} unoptimized className="size-full object-cover" />
                      ) : (
                        initials(p.name)
                      )}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[17px] leading-[23px] font-bold tracking-[-0.01em]">{p.name}</h2>
                      {[p.title, p.company].filter(Boolean).length > 0 && (
                        <p className="text-[13px] leading-[18px] font-medium text-tf-text-2">
                          {[p.title, p.company].filter(Boolean).join(", ")}
                        </p>
                      )}
                      {p.country && <p className="text-[13px] leading-[18px] text-tf-text-3">{p.country}</p>}
                    </div>
                  </div>
                  {p.bio && <p className="text-sm leading-5 text-tf-text-2">{p.bio}</p>}
                  {own.length > 0 && (
                    <ul className="mt-auto flex flex-col border-t border-tf-line pt-1">
                      {own.map((s) => (
                        <li key={s.id}>
                          <Link
                            href={`/e/${slug}/sessions/${s.id}`}
                            className={cn("flex min-h-11 items-start gap-2.5 py-2 text-sm hover:text-tf-accent-text")}
                          >
                            <span aria-hidden className="tf-dot mt-1.5" data-track={trackKey(s.trackId)} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">{s.title}</span>
                              <TimeRange start={s.start} end={s.end} className="text-[13px] text-tf-text-3" />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
