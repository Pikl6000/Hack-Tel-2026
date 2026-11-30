"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { PartyPopper, X } from "lucide-react";
import type { NotificationDto, NotificationsResponse } from "@hacktel/shared";
import { useT } from "@/components/i18n";
import { TimeRange } from "@/components/tz";

/**
 * "A seat opened up" banner: shown on the next visit after the attendee was
 * moved from a waitlist into a session. Closing it hides it for good.
 */
export function SeatNotifications({ base, slug }: { base: string; slug: string }) {
  const pathname = usePathname();
  const [items, setItems] = useState<NotificationDto[]>([]);
  const { t } = useT();
  const query = `?eventSlug=${encodeURIComponent(slug)}`;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/me/notifications${query}`, { cache: "no-store" })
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
  }, [pathname, query]);

  async function dismiss(id: string) {
    const previous = items;
    setItems((list) => list.filter((n) => n.id !== id));
    try {
      const res = await fetch(`/api/me/notifications/${encodeURIComponent(id)}/dismiss${query}`, { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      setItems(previous);
      toast.error(t("seatNotif.dismissFailed"));
    }
  }

  if (!items.length) return null;

  return (
    <div className="border-b border-tf-success-line bg-tf-success-bg text-tf-success-text" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className="tf-container flex items-start gap-3 py-2.5 text-sm">
          <PartyPopper className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">
            <span className="font-bold">{t("seatNotif.title")}</span>{" "}
            {t("seatNotif.movedPrefix")}{" "}
            <Link href={`${base}/sessions/${n.session.id}`} className="font-semibold underline underline-offset-2">
              {n.session.title}
            </Link>{" "}
            (<TimeRange start={n.session.start} end={n.session.end} />
            ). {t("seatNotif.inAgenda")}
          </p>
          <button
            type="button"
            onClick={() => dismiss(n.id)}
            className="-m-2 grid size-10 shrink-0 place-items-center rounded-full hover:bg-black/5 focus-visible:outline-2"
            aria-label={t("seatNotif.dismiss", { title: n.session.title })}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
