"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MessageSquare, Star } from "lucide-react";
import type { FeedbackSummary, SessionFeedbackSummary, SessionWithStats } from "@hacktel/shared";
import { TimeRange, useTz } from "@/components/tz";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1.5 pr-2">Session</th>
              <th className="pr-2">Room</th>
              <th className="px-2 text-right">Booked</th>
              <th className="px-2 text-right">Waitlist</th>
              <th className="px-2 text-right">Checked in</th>
              <th className="pl-2 text-right">Feedback</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              const fb = feedbackBySession.get(s.id);
              const hasFeedback = Boolean(fb && fb.count > 0);
              return (
                <tr key={s.id} className="border-t">
                  <td className="py-2 pr-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/e/${slug}/sessions/${s.id}`} className="font-medium hover:underline">
                        {s.title}
                      </Link>
                      {s.plenary && <Badge variant="secondary">Plenary</Badge>}
                    </div>
                  </td>
                  <td className="pr-2 text-muted-foreground">{roomNames[s.roomId] ?? "—"}</td>
                  <td className="px-2 text-right tabular-nums text-muted-foreground">
                    {s.plenary ? "—" : <span className="text-foreground">{s.stats.going}/{s.stats.capacity}</span>}
                  </td>
                  <td className="px-2 text-right tabular-nums text-muted-foreground">
                    {s.plenary ? "—" : <span className="text-foreground">{s.stats.waitlist}</span>}
                  </td>
                  <td className="px-2 text-right tabular-nums">{s.stats.checkedIn}</td>
                  <td className="pl-2 text-right">
                    {hasFeedback && fb ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-auto px-2 py-1"
                        onClick={() => setSelected(s)}
                        aria-label={`View feedback for ${s.title}`}
                      >
                        <Star className="size-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-medium tabular-nums">
                          {fb.average !== null ? fb.average.toFixed(1) : "—"}
                        </span>
                        <span className="text-muted-foreground tabular-nums">({fb.count})</span>
                        {fb.commentCount > 0 && (
                          <span className="ml-1 inline-flex items-center gap-0.5 text-muted-foreground tabular-nums">
                            <MessageSquare className="size-3" />
                            {fb.commentCount}
                          </span>
                        )}
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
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

              {loading && <p className="py-4 text-sm text-muted-foreground">Loading feedback…</p>}
              {error && <p className="py-4 text-sm text-destructive">{error}</p>}

              {!loading && !error && detail && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-center">
                    <div className="flex flex-col items-start sm:min-w-28 sm:items-center">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold tabular-nums">
                          {detail.average !== null ? detail.average.toFixed(1) : "—"}
                        </span>
                        <span className="text-xs text-muted-foreground">/ 5</span>
                      </div>
                      <StarRow value={Math.round(detail.average ?? 0)} />
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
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
                              <span className="w-5 text-right tabular-nums text-muted-foreground">{star}★</span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-amber-400"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-6 text-right tabular-nums text-muted-foreground">{n}</span>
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
                          <li key={c.id} className="space-y-1.5 rounded-lg border p-3">
                            <div className="flex items-center justify-between gap-2">
                              <StarRow value={c.rating} />
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {formatCommentDate(c.createdAt, tz)}
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.comment}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground">No written comments for this session yet.</p>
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
            n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40",
          )}
        />
      ))}
    </span>
  );
}
