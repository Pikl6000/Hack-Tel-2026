import { cn } from "@/lib/utils";
import { trackKey } from "./track";

/** Magenta LIVE pill with glow. Sizes: sm 22px, md 28px, lg 40px. */
export function LivePill({ size = "sm", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  return <span className={cn("tf-live", size === "md" && "tf-live--md", size === "lg" && "tf-live--lg", className)}>LIVE</span>;
}

/** Track label with coloured dot. Always shows the name (never colour alone). */
export function TrackBadge({ trackId, name, className }: { trackId?: string; name: string; className?: string }) {
  return (
    <span className={cn("tf-badge tf-badge--track", className)} data-track={trackKey(trackId)}>
      {name}
    </span>
  );
}

/** Uppercase session type badge: TALK, WORKSHOP, KEYNOTE … */
export function TypeBadge({ type, className }: { type: string; className?: string }) {
  return <span className={cn("tf-badge tf-badge--type", className)}>{type}</span>;
}
