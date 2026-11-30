"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, CalendarSync, Download, RefreshCw } from "lucide-react";
import type { CalendarRotateResponse } from "@hacktel/shared";
import { useT } from "@/components/i18n";

/**
 * Personal calendar sync card in My day (#30): subscribe via webcal, download .ics,
 * or rotate the dedicated calendar token (two-click confirm so it works in iframes).
 */
export function CalendarSyncCard({
  slug,
  initialPath,
  host,
  proto,
}: {
  slug: string;
  initialPath: string;
  host: string;
  proto: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [feedPath, setFeedPath] = useState(initialPath);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFeedPath(initialPath);
  }, [initialPath]);

  useEffect(() => {
    if (!armed || busy) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed, busy]);

  const webcal = `webcal://${host}${feedPath}`;
  const httpsFeed = `${proto}://${host}${feedPath}`;

  async function rotate() {
    setBusy(true);
    try {
      const res = await fetch(`/api/me/calendar/rotate?eventSlug=${encodeURIComponent(slug)}`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as Partial<CalendarRotateResponse> & { error?: string };
      if (!res.ok || !body.calendarPath) {
        throw new Error(body.error || t("my.rotateFailed"));
      }
      setFeedPath(body.calendarPath);
      setArmed(false);
      toast.success(t("my.rotatedToast"));
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("my.rotateFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tf-card flex flex-col gap-3" aria-labelledby="cal-title">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-tf-info-bg text-tf-info-text">
          <CalendarPlus className="size-5" />
        </span>
        <div className="flex flex-col gap-0.5">
          <strong id="cal-title" className="text-base">
            {t("my.calSync")}
          </strong>
          <span className="text-sm leading-5 text-tf-text-2">{t("my.calSyncText")}</span>
        </div>
      </div>
      <a href={webcal} className="tf-btn tf-btn--inverse tf-btn--block min-h-12">
        <CalendarSync aria-hidden /> {t("my.subscribe")}
      </a>
      <a href={feedPath} className="tf-btn tf-btn--quiet tf-btn--block text-sm">
        <Download aria-hidden /> {t("my.download")}
      </a>
      <p className="text-xs leading-4 break-all text-tf-text-3">
        {t("my.googleHint")} <code className="text-tf-text-2">{httpsFeed}</code>
      </p>
      <div className="border-t border-tf-line pt-3">
        {armed ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs leading-4 text-tf-warning-text">{t("my.rotateHint")}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void rotate()}
              className="tf-btn tf-btn--block border-tf-warning-line bg-tf-warning-bg text-sm text-tf-warning-text"
            >
              <RefreshCw aria-hidden className={busy ? "animate-spin" : undefined} />
              {busy ? t("my.rotating") : t("my.rotateConfirm")}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setArmed(true)}
            className="tf-btn tf-btn--ghost tf-btn--block text-sm"
          >
            <RefreshCw aria-hidden /> {t("my.rotateLink")}
          </button>
        )}
      </div>
    </section>
  );
}
