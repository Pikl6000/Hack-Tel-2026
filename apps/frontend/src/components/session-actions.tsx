"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { toast } from "sonner";
import { AlertCircle, CalendarPlus, Check, CheckCircle2, ScanLine, Star } from "lucide-react";
import type { RegistrationStatus } from "@hacktel/shared";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** Turns a failed check-in response into a readable message (409 = no free seat). */
async function checkInErrorMessage(res: Response, t: ReturnType<typeof useT>["t"]): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; details?: { reason?: string } };
  if (res.status === 409 && body.details?.reason === "full") return t("checkin.full");
  if (res.status === 409 && body.details?.reason === "waitlist") return t("checkin.waitlist");
  return body.error ?? t("checkin.failed");
}

export function AddToCalendarButton({ sessionId }: { sessionId: string }) {
  const { t } = useT();
  return (
    <a href={`/api/sessions/${sessionId}/ics`} className="tf-btn tf-btn--quiet">
      <CalendarPlus aria-hidden /> {t("cal.add")}
    </a>
  );
}

export function CheckInButton({ sessionId, loggedIn, checkedIn = false, primary = false }: {
  sessionId: string;
  loggedIn: boolean;
  checkedIn?: boolean;
  primary?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const { t } = useT();
  if (!loggedIn) return null;
  const done = checkedIn || checked;
  return (
    <button
      type="button"
      className={cn("tf-btn tf-btn--lg tf-btn--block", done ? "tf-btn--checked" : primary ? "tf-btn--primary" : "tf-btn--secondary")}
      disabled={busy || done}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await fetch(`/api/sessions/${sessionId}/checkin`, { method: "POST" });
          if (res.status === 409) {
            toast.error(await checkInErrorMessage(res, t));
            return;
          }
          if (!res.ok) throw new Error(t("checkin.failed"));
          setChecked(true);
          toast.success(t("checkin.toast"));
          router.refresh();
        } catch {
          toast.error(t("checkin.failedRetry"));
        } finally {
          setBusy(false);
        }
      }}
    >
      {done ? <Check aria-hidden /> : <ScanLine aria-hidden />}
      {done ? t("checkin.done") : busy ? t("checkin.busy") : t("checkin.do")}
    </button>
  );
}

export function DoorCheckInBanner({
  sessionId,
  slug,
  initialStatus,
  autoCheckIn,
}: {
  sessionId: string;
  slug: string;
  initialStatus?: RegistrationStatus;
  autoCheckIn: boolean;
}) {
  const router = useRouter();
  const startedRef = useRef(false);
  const { t } = useT();
  const [phase, setPhase] = useState<"idle" | "checking" | "checked_in" | "already" | "error">(() => {
    if (!autoCheckIn) return "idle";
    return initialStatus === "checked_in" ? "already" : "checking";
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCheckIn = useCallback(async () => {
    setPhase("checking");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/checkin`, {
        method: "POST",
      });
      if (res.status === 401) {
        const nextUrl = `/e/${slug}/sessions/${sessionId}?checkin=1`;
        router.replace(`/e/${slug}/login?next=${encodeURIComponent(nextUrl)}`);
        return;
      }
      if (!res.ok) throw new Error(await checkInErrorMessage(res, t));
      setPhase("checked_in");
      toast.success(t("checkin.toast"));
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("checkin.couldNot"));
      setPhase("error");
    }
  }, [router, sessionId, slug, t]);

  useEffect(() => {
    if (!autoCheckIn || startedRef.current) return;
    startedRef.current = true;

    // Strip ?checkin=1 while keeping local banner state visible.
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("checkin")) {
        url.searchParams.delete("checkin");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    }

    if (initialStatus === "checked_in") {
      setPhase("already");
      return;
    }

    void runCheckIn();
  }, [autoCheckIn, initialStatus, runCheckIn]);

  if (phase === "idle") return null;

  if (phase === "checking") {
    return (
      <div
        role="status"
        className="mb-5 flex items-center gap-3 rounded-[16px] border border-tf-line bg-tf-surface p-4 text-sm font-semibold text-tf-text"
      >
        <ScanLine className="size-5 shrink-0 text-tf-accent-text" aria-hidden />
        <span>{t("checkin.doorBusy")}</span>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div role="alert" className="tf-conflict mb-5 flex-wrap items-center justify-between gap-3 rounded-[16px] p-4">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">{t("checkin.doorFailed")}</p>
            <p>{errorMsg ?? t("checkin.tryAgain")}</p>
          </div>
        </div>
        <button type="button" onClick={() => void runCheckIn()} className="tf-btn tf-btn--secondary">
          {t("checkin.retry")}
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="mb-5 flex items-center gap-3 rounded-[16px] border border-tf-success-line bg-tf-success-bg p-4 text-tf-success-text"
    >
      <CheckCircle2 className="size-6 shrink-0" aria-hidden />
      <div>
        <p className="font-bold">
          {phase === "already" ? t("checkin.already") : t("checkin.toast")}
        </p>
        <p className="text-sm opacity-90">{t("checkin.viaDoor")}</p>
      </div>
    </div>
  );
}

const ratingWords = ["", "fb.word1", "fb.word2", "fb.word3", "fb.word4", "fb.word5"] as const;

export function FeedbackForm({ sessionId }: { sessionId: string }) {
  const commentId = useId();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const { t, tn } = useT();

  if (sent) return (
    <div role="status" className="flex items-center gap-3 rounded-xl border border-tf-success-line bg-tf-success-bg p-4 text-tf-success-text">
      <Check className="size-6 shrink-0" aria-hidden />
      <div><p className="font-bold">{t("fb.thanks")}</p><p className="text-sm">{t("fb.saved")}</p></div>
    </div>
  );

  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!rating || busy) return;
      setBusy(true);
      try {
        const res = await fetch(`/api/sessions/${sessionId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rating, comment: comment || undefined }),
        });
        if (!res.ok) throw new Error(t("fb.failed"));
        setSent(true);
      } catch {
        toast.error(t("fb.failedRetry"));
      } finally {
        setBusy(false);
      }
    }}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5" role="radiogroup" aria-label={t("fb.group")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={tn("fb.stars", n)}
              tabIndex={rating === n || (!rating && n === 1) ? 0 : -1}
              disabled={busy}
              onClick={() => setRating(n)}
              onKeyDown={(event) => {
                const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                event.preventDefault();
                const next = ((n - 1 + step + 5) % 5) + 1;
                setRating(next);
                (event.currentTarget.parentElement?.children[next - 1] as HTMLButtonElement)?.focus();
              }}
              className="flex size-[52px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-tf-line-strong bg-tf-surface disabled:opacity-50">
              <Star aria-hidden className={cn("size-[30px]", n <= rating ? "fill-tf-accent text-tf-accent" : "text-tf-text-3")} />
            </button>
          ))}
        </div>
        <p className="text-sm font-semibold text-tf-text-2" aria-live="polite">{rating ? t("fb.of5", { n: rating, word: t(ratingWords[rating] as Exclude<(typeof ratingWords)[number], "">) }) : t("fb.tap")}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={commentId} className="text-sm font-semibold">{t("fb.anything")} <span className="font-normal text-tf-text-3">{t("fb.optional")}</span></label>
        <Textarea id={commentId} rows={3} maxLength={1000} placeholder={t("fb.placeholder")} value={comment} onChange={(e) => setComment(e.target.value)} disabled={busy} />
      </div>
      <button type="submit" className="tf-btn tf-btn--primary" disabled={!rating || busy} aria-busy={busy}>{busy ? t("fb.sending") : t("fb.send")}</button>
    </form>
  );
}
