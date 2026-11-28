"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { PartyPopper, X } from "lucide-react";
import type { NotificationDto, NotificationsResponse } from "@hacktel/shared";
import { TimeRange } from "@/components/tz";

/**
 * "A seat opened up" banner: shown on the next visit after the attendee was
 * moved from a waitlist into a session. Closing it hides it for good.
 */
export function SeatNotifications({ base }: { base: string }) {
  const pathname = usePathname();
  const [items, setItems] = useState<NotificationDto[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/notifications", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<NotificationsResponse>) : null))
      .then((body) => {
        if (!cancelled && body) setItems(body.notifications);
      })
      .catch(() => {
        /* offline: nothing new to show */
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function dismiss(id: string) {
    const previous = items;
    setItems((list) => list.filter((n) => n.id !== id));
    try {
      const res = await fetch(`/api/me/notifications/${encodeURIComponent(id)}/dismiss`, { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      setItems(previous);
      toast.error("Could not close the notification — try again");
    }
  }

  if (!items.length) return null;

  return (
    <div className="border-b border-tf-success-line bg-tf-success-bg text-tf-success-text" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className="tf-container flex items-start gap-3 py-2.5 text-sm">
          <PartyPopper className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">
            <span className="font-bold">A seat opened up — you’re in!</span>{" "}
            You moved from the waitlist to{" "}
            <Link href={`${base}/sessions/${n.session.id}`} className="font-semibold underline underline-offset-2">
              {n.session.title}
            </Link>{" "}
            (<TimeRange start={n.session.start} end={n.session.end} />
            ). It’s now in your agenda.
          </p>
          <button
            type="button"
            onClick={() => dismiss(n.id)}
            className="-m-2 grid size-10 shrink-0 place-items-center rounded-full hover:bg-black/5 focus-visible:outline-2"
            aria-label={`Dismiss notification about ${n.session.title}`}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
