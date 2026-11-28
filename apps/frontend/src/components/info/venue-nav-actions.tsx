"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, MapPin } from "lucide-react";
import { detectDevicePlatform, getVenueNavigation, type DevicePlatform, type Venue } from "@/lib/venue-maps";
import { useT } from "@/components/i18n";
import { cn } from "@/lib/utils";

type Props = {
  venue: Venue;
  /** "hero" sits on the dark hero header; "card" sits on light card surfaces. */
  variant?: "hero" | "card";
};

/**
 * Split button: the main part opens the venue in the default app (Apple Maps on iOS,
 * Google Maps elsewhere); the attached chevron lists the other apps (Waze, Google/Apple Maps).
 */
export function VenueNavActions({ venue, variant = "hero" }: Props) {
  const [platform, setPlatform] = useState<DevicePlatform>("other");
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPlatform(detectDevicePlatform());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const nav = getVenueNavigation(venue, platform);
  if (!nav) return null;

  const isHero = variant === "hero";
  const btnHeight = isHero ? "min-h-12 min-[900px]:min-h-[52px]" : "min-h-11";

  const hasMore = nav.secondary.length > 0;

  return (
    <div ref={menuRef} className={cn("relative flex items-stretch", isHero && "w-full min-[900px]:w-auto")}>
      <a
        href={nav.primary.href}
        target="_blank"
        rel="noreferrer"
        className={cn("tf-btn tf-btn--primary flex-1 min-[900px]:flex-none", hasMore && "rounded-r-none", btnHeight)}
      >
        <MapPin aria-hidden />
        <span>{t("map.openIn", { app: nav.primary.label })}</span>
        <ArrowUpRight aria-hidden />
      </a>

      {hasMore && (
        <>
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={t("map.openInMenu")}
            title={t("map.openInMenu")}
            onClick={() => setOpen((prev) => !prev)}
            className={cn("tf-btn tf-btn--primary rounded-l-none px-3", btnHeight)}
            // A thin light seam between the two halves of the split button.
            style={{ borderLeftColor: "color-mix(in srgb, var(--on-accent) 35%, var(--accent))" }}
          >
            <ChevronDown className={cn("transition-transform duration-150", open && "rotate-180")} aria-hidden />
          </button>

          {open && (
            <div
              role="menu"
              className={cn(
                "absolute top-[calc(100%+8px)] right-0 z-40 min-w-56 max-w-[calc(100vw-2rem)] rounded-[16px] border border-tf-line bg-tf-surface p-1.5 text-tf-text",
              )}
              style={{ boxShadow: "var(--shadow-toast)" }}
            >
              <p className="px-3 pt-1.5 pb-1 text-xs font-bold tracking-[0.06em] text-tf-text-3 uppercase">{t("map.openInMenu")}</p>
              {nav.secondary.map((option) => (
                <a
                  key={option.id}
                  role="menuitem"
                  href={option.href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-[10px] px-3 text-[15px] font-semibold text-tf-text hover:bg-tf-sunken"
                >
                  <span>{option.label}</span>
                  <ArrowUpRight className="size-4 text-tf-text-3" aria-hidden />
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
