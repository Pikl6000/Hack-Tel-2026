"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Check, ScanLine, Star } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function AddToCalendarButton({ sessionId }: { sessionId: string }) {
  return (
    <a href={`/api/sessions/${sessionId}/ics`} className="tf-btn tf-btn--quiet">
      <CalendarPlus aria-hidden /> Add to calendar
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
          if (!res.ok) throw new Error("Check-in failed");
          setChecked(true);
          toast.success("Checked in — enjoy the session!");
          router.refresh();
        } catch {
          toast.error("Check-in failed. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {done ? <Check aria-hidden /> : <ScanLine aria-hidden />}
      {done ? "Checked in" : busy ? "Checking in…" : "Check in"}
    </button>
  );
}

const ratingWords = ["", "Not for me", "Could be better", "Good", "Very good", "Excellent"];

export function FeedbackForm({ sessionId }: { sessionId: string }) {
  const commentId = useId();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (sent) return (
    <div role="status" className="flex items-center gap-3 rounded-xl border border-tf-success-line bg-tf-success-bg p-4 text-tf-success-text">
      <Check className="size-6 shrink-0" aria-hidden />
      <div><p className="font-bold">Thanks — feedback sent</p><p className="text-sm">Your rating has been saved.</p></div>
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
        if (!res.ok) throw new Error("Could not send feedback");
        setSent(true);
      } catch {
        toast.error("Could not send feedback. Try again.");
      } finally {
        setBusy(false);
      }
    }}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5" role="radiogroup" aria-label="Rating, 1 to 5 stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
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
        <p className="text-sm font-semibold text-tf-text-2" aria-live="polite">{rating ? `${rating} of 5 · ${ratingWords[rating]}` : "Tap a star to rate"}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={commentId} className="text-sm font-semibold">Anything to add? <span className="font-normal text-tf-text-3">(optional)</span></label>
        <Textarea id={commentId} rows={3} maxLength={1000} placeholder="What worked, what could be better…" value={comment} onChange={(e) => setComment(e.target.value)} disabled={busy} />
      </div>
      <button type="submit" className="tf-btn tf-btn--primary" disabled={!rating || busy} aria-busy={busy}>{busy ? "Sending feedback…" : "Send feedback"}</button>
    </form>
  );
}
