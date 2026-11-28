"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MessageSquare, Star } from "lucide-react";
import type { FeedbackSummary, SessionFeedbackSummary, SessionWithStats } from "@hacktel/shared";
import { TimeRange, useTz } from "@/components/tz";
import { capacityLevel, trackKey } from "@/components/tf/track";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Props = {
  slug: string;
  sessions: SessionWithStats[];
  roomNames: Record<string, string>;
  feedback: SessionFeedbackSummary[];
};

const STARS = [5, 4, 3, 2, 1] as const;
/** Amber star (capacity "busy" amber token). */
const STAR_ON = "fill-[var(--cap-busy)] text-[var(--cap-busy)]";

function formatCommentDate(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

export function AdminSessionsTable({ slug, sessions, roomNames, feedback }: Props) {
  const { tz } = useTz();
  const [selected, setSelected] = useState<SessionWithStats | null>(null);
  const [detail, setDetail] = useState<FeedbackSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const feedbackBySession = useMemo(
    () => new Map(feedback.map((f) => [f.sessionId, f])),
    [feedback],
  );

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setDetail(null);

    fetch(`/api/sessions/${encodeURIComponent(selected.id)}/feedback`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({ error: "Could not load feedback" }))) as {
            error?: string;
          };
          throw new Error(body.error ?? "Could not load feedback");
        }
        return (await res.json()) as FeedbackSummary;
      })
      .then((data) => {
        setDetail(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not load feedback");
        setLoading(false);
      });

    return () => controller.abort();
  }, [selected]);

  const feedbackButton = (s: SessionWithStats) => {
    const fb = feedbackBySession.get(s.id);
    if (!fb || fb.count === 0) return <span className="text-tf-text-3">—</span>;
    return (
      <button
        type="button"
        className="inline-flex min-h-9 items-center gap-1 rounded-[10px] px-2 hover:bg-tf-sunken"
        onClick={() => setSelected(s)}
        aria-label={`View feedback for ${s.title}`}
      >
        <Star className={cn("size-3.5", STAR_ON)} />
        <span className="font-bold">{fb.average !== null ? fb.average.toFixed(1) : "—"}</span>
        <span className="text-tf-text-3">({fb.count})</span>
        {fb.commentCount > 0 && (
          <span className="ml-1 inline-flex items-center gap-0.5 text-tf-text-3">
            <MessageSquare className="size-3" />
            {fb.commentCount}
          </span>
        )}
      </button>
    );
  };

  const fillMeter = (s: SessionWithStats) => {
    const pct = Math.min(100, Math.round((s.stats.going / Math.max(1, s.stats.capacity)) * 100));
    const level = s.stats.going >= s.stats.capacity ? "full" : capacityLevel(s.stats.going, s.stats.capacity);
    return (
      <span className="tf-cap flex-row items-center gap-2.5" data-level={level}>
        <span
          className="tf-cap__bar flex-1"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={s.stats.capacity}
          aria-valuenow={Math.min(s.stats.going, s.stats.capacity)}
          aria-label={`${s.stats.going} of ${s.stats.capacity} seats booked`}
        >
          <span className="tf-cap__fill block" style={{ width: `${pct}%` }} />
        </span>
        <span className="tf-cap__status w-[52px] shrink-0 text-xs">
          {s.stats.going}/{s.stats.capacity}
        </span>
      </span>
    );
  };

  return (
    <>
      {/* Phone: one card per session, so nothing hides behind a sideways scroll. */}
      <ul className="flex flex-col sm:hidden">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 border-t border-tf-line px-6 py-3.5 text-sm tabular-nums">
            <span className="flex items-start gap-2.5">
              <span aria-hidden className="tf-dot mt-1.5" data-track={trackKey(s.trackId)} />
              <Link href={`/e/${slug}/sessions/${s.id}`} className="min-w-0 flex-1 font-semibold text-tf-text hover:text-tf-accent-text hover:underline">
                {s.title}
              </Link>
              {s.plenary && <span className="tf-badge tf-badge--type shrink-0">Plenary</span>}
            </span>
            <span className="pl-[18px] text-xs text-tf-text-3">
              <TimeRange start={s.start} end={s.end} /> · {roomNames[s.roomId] ?? "—"}
            </span>
            {!s.plenary && <span className="pl-[18px]">{fillMeter(s)}</span>}
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[18px] text-xs text-tf-text-2">
              {!s.plenary && (
                <span>
                  Waitlist <b className="text-tf-text">{s.stats.waitlist}</b>
                </span>
              )}
              <span className={cn(s.stats.checkedIn > 0 && "text-tf-success-text")}>
                Checked in <b>{s.stats.checkedIn}</b>
              </span>
              <span className="-ml-2 inline-flex items-center">{feedbackButton(s)}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs tracking-[0.06em] text-tf-text-3 uppercase">
              <th scope="col" className="py-2 pr-2 pl-6 font-bold">Session</th>
              <th scope="col" className="p-2 font-bold">Slot · Room</th>
              <th scope="col" className="w-[150px] p-2 font-bold">Fill</th>
              <th scope="col" className="p-2 text-right font-bold">Waitlist</th>
              <th scope="col" className="p-2 text-right font-bold whitespace-nowrap">Checked in</th>
              <th scope="col" className="py-2 pr-6 pl-2 text-right font-bold">Feedback</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              return (
                <tr key={s.id} className="border-t border-tf-line">
                  <td className="min-w-[200px] py-2.5 pr-2 pl-6">
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden className="tf-dot" data-track={trackKey(s.trackId)} />
                      <Link href={`/e/${slug}/sessions/${s.id}`} className="font-semibold text-tf-text hover:text-tf-accent-text hover:underline">
                        {s.title}
                      </Link>
                      {s.plenary && <span className="tf-badge tf-badge--type shrink-0">Plenary</span>}
                    </span>
                  </td>
                  {/* Slot and room share a column so all columns fit the card on a laptop screen. */}
                  <td className="p-2 whitespace-nowrap text-tf-text-2">
                    <TimeRange start={s.start} end={s.end} />
                    <span className="block text-xs text-tf-text-3">{roomNames[s.roomId] ?? "—"}</span>
                  </td>
                  <td className="min-w-[130px] p-2">
                    {s.plenary ? <span className="text-tf-text-3">—</span> : fillMeter(s)}
                  </td>
                  <td className="p-2 text-right font-bold text-tf-text-2">{s.plenary ? "—" : s.stats.waitlist}</td>
                  <td className={cn("p-2 text-right", s.stats.checkedIn > 0 ? "font-bold text-tf-success-text" : "text-tf-text-2")}>
                    {s.stats.checkedIn}
                  </td>
                  <td className="py-2 pr-6 pl-2 text-right">
                    {feedbackButton(s)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {roomNames[selected.roomId] && (
                    <>
                      <span>{roomNames[selected.roomId]}</span>
                      <span>·</span>
                    </>
                  )}
                  <TimeRange start={selected.start} end={selected.end} />
                </DialogDescription>
              </DialogHeader>

              {loading && <p className="py-4 text-sm text-tf-text-3">Loading feedback…</p>}
              {error && <p className="py-4 tf-conflict">{error}</p>}

              {!loading && !error && detail && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-4 rounded-[12px] border border-tf-line bg-tf-surface-2 p-3 sm:flex-row sm:items-center">
                    <div className="flex flex-col items-start sm:min-w-28 sm:items-center">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold tabular-nums">
                          {detail.average !== null ? detail.average.toFixed(1) : "—"}
                        </span>
                        <span className="text-xs text-tf-text-3">/ 5</span>
                      </div>
                      <StarRow value={Math.round(detail.average ?? 0)} />
                      <p className="mt-1 text-xs text-tf-text-3 tabular-nums">
                        {detail.count} {detail.count === 1 ? "rating" : "ratings"}
                      </p>
                    </div>

                    {detail.distribution && detail.count > 0 && (
                      <div className="flex-1 space-y-1">
                        {STARS.map((star) => {
                          const n = detail.distribution?.[star] ?? 0;
                          const pct = detail.count ? (n / detail.count) * 100 : 0;
                          return (
                            <div key={star} className="flex items-center gap-2 text-xs">
                              <span className="w-5 text-right tabular-nums text-tf-text-3">{star}★</span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--cap-track)]">
                                <div
                                  className="h-full rounded-full bg-[var(--cap-busy)]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-6 text-right tabular-nums text-tf-text-3">{n}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-medium">
                      Comments ({detail.comments?.length ?? 0})
                    </h3>
                    {detail.comments && detail.comments.length > 0 ? (
                      <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                        {detail.comments.map((c) => (
                          <li key={c.id} className="space-y-1.5 rounded-[12px] border border-tf-line p-3">
                            <div className="flex items-center justify-between gap-2">
                              <StarRow value={c.rating} />
                              <span className="text-xs text-tf-text-3 tabular-nums">
                                {formatCommentDate(c.createdAt, tz)}
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.comment}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-tf-text-3">No written comments for this session yet.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function StarRow({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            "size-3.5",
            n <= value ? STAR_ON : "text-tf-line-strong",
          )}
        />
      ))}
    </span>
  );
}
