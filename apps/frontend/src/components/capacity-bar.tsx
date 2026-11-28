import { cn } from "@/lib/utils";
import type { SessionStats } from "@hacktel/shared";

export function CapacityBar({ stats, className }: { stats: SessionStats; className?: string }) {
  const pct = Math.min(100, Math.round((stats.going / Math.max(1, stats.capacity)) * 100));
  const tone = pct >= 100 ? "bg-destructive" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className={cn("space-y-1", className)}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {stats.going}/{stats.capacity} seats
        {stats.waitlist > 0 && ` · ${stats.waitlist} waiting`}
      </p>
    </div>
  );
}
