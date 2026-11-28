"use client";

import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n";
import { capacityLevel } from "@/components/tf/track";
import type { SessionStats } from "@hacktel/shared";

/** TF capacity meter: bar + words ("Filling up") + "42/70 seats · 3 waiting". */
export function CapacityBar({ stats, className }: { stats: SessionStats; className?: string }) {
  const pct = Math.min(100, Math.round((stats.going / Math.max(1, stats.capacity)) * 100));
  const level = stats.going >= stats.capacity ? "full" : capacityLevel(stats.going, stats.capacity);
  const { t } = useT();
  const label = t(level === "full" && stats.going >= stats.capacity ? "cap.full" : level === "ok" ? "cap.ok" : level === "busy" ? "cap.busy" : "cap.almost");
  return (
    <div className={cn("tf-cap", className)} data-level={level}>
      <div
        className="tf-cap__bar"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={stats.capacity}
        aria-valuenow={Math.min(stats.going, stats.capacity)}
        aria-label={t("cap.meter", { label, going: stats.going, capacity: stats.capacity })}
      >
        <div className="tf-cap__fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="tf-cap__row">
        <span className="tf-cap__status">{label}</span>
        <span className="tf-cap__count">
          {t("cap.seats", { going: stats.going, capacity: stats.capacity })}
          {stats.waitlist > 0 && ` · ${t("cap.waiting", { n: stats.waitlist })}`}
        </span>
      </div>
    </div>
  );
}
