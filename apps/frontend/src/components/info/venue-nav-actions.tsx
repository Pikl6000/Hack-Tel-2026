"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, MapPin } from "lucide-react";
import { detectDevicePlatform, getVenueNavigation, type DevicePlatform, type Venue } from "@/lib/venue-maps";
import { cn } from "@/lib/utils";

type Props = {
  venue: Venue;
  /** "hero" sits on the dark hero header; "card" sits on light card surfaces. */
  variant?: "hero" | "card";
};

/**
 * Primary navigation button (Apple Maps on iOS, Google Maps elsewhere)
 * paired with an "Open in…" menu offering the remaining apps (Waze, Google/Apple Maps).
 */
export function VenueNavActions({ venue, variant = "hero" }: Props) {
  const [platform, setPlatform] = useState<DevicePlatform>("other");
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

  return (
    <div className={cn("flex flex-wrap items-center gap-2.5", isHero && "w-full min-[900px]:w-auto")}>
      <a
        href={nav.primary.href}
        target="_blank"
        rel="noreferrer"
        className={cn("tf-btn tf-btn--primary flex-1 min-[900px]:flex-none", btnHeight)}
      >
        <MapPin aria-hidden />
        <span>Open in {nav.primary.label}</span>
        <ArrowUpRight aria-hidden />
      </a>

      {nav.secondary.length > 0 && (
        <div ref={menuRef} className="relative">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className={cn("tf-btn", isHero ? "tf-btn--ghost" : "tf-btn--quiet", btnHeight)}
          >
            <span>Open in…</span>
            <ChevronDown className={cn("transition-transform duration-150", open && "rotate-180")} aria-hidden />
          </button>

          {open && (
            <div
              role="menu"
              data-theme="light"
              className="absolute right-0 top-[calc(100%+8px)] z-40 min-w-48 rounded-[16px] border border-tf-line bg-tf-surface p-1.5 text-tf-text min-[900px]:left-0 min-[900px]:right-auto"
              style={{ boxShadow: "var(--shadow-toast)" }}
            >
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
        </div>
      )}
    </div>
  );
}
