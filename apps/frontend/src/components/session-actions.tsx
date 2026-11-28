"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, ScanLine, Star } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function AddToCalendarButton({ sessionId }: { sessionId: string }) {
  return (
    <a href={`/api/sessions/${sessionId}/ics`} className={buttonVariants({ variant: "outline" })}>
      <CalendarPlus /> Add to calendar
    </a>
  );
}

export function CheckInButton({ sessionId, loggedIn }: { sessionId: string; loggedIn: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!loggedIn) return null;
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await fetch(`/api/sessions/${sessionId}/checkin`, { method: "POST" });
        setBusy(false);
        if (res.ok) {
          toast.success("Checked in — enjoy the session!");
          router.refresh();
        } else toast.error("Check-in failed");
      }}
    >
      <ScanLine /> Check in
    </Button>
  );
}

export function FeedbackForm({ sessionId }: { sessionId: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) return <p className="text-sm text-muted-foreground">Thanks for your feedback! 🙌</p>;

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rating) return toast("Pick 1–5 stars first");
        const res = await fetch(`/api/sessions/${sessionId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rating, comment: comment || undefined }),
        });
        if (res.ok) setSent(true);
        else toast.error("Could not send feedback");
      }}
    >
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)}
            className="p-1"
          >
            <Star className={cn("size-6", n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
          </button>
        ))}
      </div>
      <Textarea placeholder="What did you take away? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <Button type="submit">Send feedback</Button>
    </form>
  );
}
