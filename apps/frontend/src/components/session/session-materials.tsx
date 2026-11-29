"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, FileText, Loader2, Sparkles } from "lucide-react";
import type { SlidesSummary, SlidesSummaryResponse } from "@hacktel/shared";
import { useT } from "@/components/i18n";
import { cn } from "@/lib/utils";

const isPdf = (url: string) => /\.pdf($|[?#])/i.test(url);
/** Same rule as the admin input (`HTTP_URL_OR_PATH` in shared/schemas.ts); also guards data stored before that validation. */
const isSafe = (url: string) => /^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i.test(url);

/**
 * Link to the speaker's slides (`Session.slidesUrl`), plus an on-demand AI summary
 * for PDF slide decks (`P-26a`, `#126`, never stored).
 */
export function SlidesCard({
  url,
  sessionId,
  slug,
  loggedIn = false,
}: {
  url?: string;
  sessionId?: string;
  slug?: string;
  loggedIn?: boolean;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const [summary, setSummary] = useState<SlidesSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!url || !isSafe(url)) return null;
  const canSummarize = Boolean(sessionId && isPdf(url));

  async function summarize() {
    if (!sessionId) return;
    if (!loggedIn && slug) {
      router.push(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/sessions/${sessionId}`)}`);
      return;
    }
    if (summary) {
      setOpen(true);
      return;
    }
    setOpen(true);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/slides-summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      if (res.status === 401 && slug) {
        router.push(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/sessions/${sessionId}`)}`);
        return;
      }
      if (!res.ok) {
        if (res.status === 422) setError(t("slides.summaryNoText"));
        else if (res.status === 429) setError(t("slides.summaryRate"));
        else setError(t("slides.summaryUnavailable"));
        return;
      }
      const data = (await res.json()) as SlidesSummaryResponse;
      setSummary(data.result);
    } catch {
      setError(t("slides.summaryUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="tf-card flex min-h-16 min-w-[240px] flex-1 items-center gap-3.5 p-4 transition-colors hover:border-tf-line-strong"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-tf-accent-subtle text-tf-accent-text" aria-hidden>
            <FileText className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-tf-text">{t("slides.label")}</span>
            <span className="block text-sm text-tf-text-3">{isPdf(url) ? t("slides.pdf") : t("slides.web")}</span>
          </span>
          <ArrowUpRight className="size-5 shrink-0 text-tf-text-3" aria-hidden />
        </a>
        {canSummarize && (!open || (!summary && !busy && !error)) && (
          <button type="button" onClick={summarize} disabled={busy} className="tf-btn tf-btn--secondary">
            <Sparkles aria-hidden /> {t("slides.summarize")}
          </button>
        )}
      </div>

      {canSummarize && open && (
        <div className="tf-card space-y-3 p-4" role="region" aria-label={t("slides.summaryTitle")} aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-tf-accent-text">
              <Sparkles className="size-4" aria-hidden /> {t("slides.summaryTitle")}
            </span>
            {!busy && (
              <button type="button" onClick={() => setOpen(false)} className="tf-link min-h-0 text-xs">
                {t("slides.hideSummary")}
              </button>
            )}
          </div>

          {busy && (
            <p className="flex items-center gap-2 text-sm text-tf-text-2">
              <Loader2 className="size-4 animate-spin" aria-hidden /> {t("slides.summarizing")}
            </p>
          )}

          {!busy && error && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-tf-text-2">
              <p>{error}</p>
              <button type="button" onClick={summarize} className="tf-btn tf-btn--secondary">
                {t("chat.retry")}
              </button>
            </div>
          )}

          {!busy && summary && (
            <>
              <p className="text-[15px] leading-relaxed text-tf-text-2">{summary.summary}</p>
              {summary.keyPoints.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="tf-overline">{t("slides.keyPoints")}</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-tf-text-2">
                    {summary.keyPoints.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-tf-text-3">{t("chat.disclaimer")}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Compact "Slides" button for the session side panel. */
export function SlidesButton({ url, className }: { url?: string; className?: string }) {
  const { t } = useT();
  if (!url || !isSafe(url)) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn("tf-btn tf-btn--secondary", className)}>
      <FileText aria-hidden /> {t("slides.label")}
    </a>
  );
}
