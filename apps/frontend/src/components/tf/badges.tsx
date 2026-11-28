"use client";

import { useT } from "@/components/i18n";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { trackKey } from "./track";

/** Magenta LIVE pill with glow. Sizes: sm 22px, md 28px, lg 40px. */
export function LivePill({ size = "sm", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  const { t } = useT();
  return <span className={cn("tf-live", size === "md" && "tf-live--md", size === "lg" && "tf-live--lg", className)}>{t("common.live")}</span>;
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
  const { t } = useT();
  const key = `type.${type}` as MessageKey;
  const label = t(key);
  return <span className={cn("tf-badge tf-badge--type", className)}>{label === key ? type : label}</span>;
}
