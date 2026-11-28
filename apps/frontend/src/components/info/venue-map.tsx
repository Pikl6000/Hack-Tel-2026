"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { detectDevicePlatform, getVenueNavigation, hasCoordinates, type DevicePlatform, type Venue } from "@/lib/venue-maps";

const VenueMapCanvas = dynamic(() => import("./venue-map-canvas"), {
  ssr: false,
  loading: () => (
    <div
      className="flex h-[240px] w-full items-center justify-center bg-tf-surface-2 text-sm text-tf-text-3 min-[900px]:h-[280px]"
      aria-label="Loading map"
    >
      Loading map…
    </div>
  ),
});

type Props = {
  venue: Venue;
  brandColor: string;
};

/**
 * Interactive Leaflet venue map card with a custom branded pin and one-tap
 * navigation links (Apple Maps on iOS, Google Maps elsewhere, plus Waze).
 */
export function VenueMapCard({ venue, brandColor }: Props) {
  const [platform, setPlatform] = useState<DevicePlatform>("other");

  useEffect(() => {
    setPlatform(detectDevicePlatform());
  }, []);

  const nav = getVenueNavigation(venue, platform);
  const coords = hasCoordinates(venue);

  if (!coords && !nav) return null;

  return (
    <div className="tf-card overflow-hidden p-0">
      {coords && nav && (
        <div className="relative isolate overflow-hidden border-b border-tf-line">
          <VenueMapCanvas
            lat={venue.lat}
            lng={venue.lng}
            name={venue.name}
            address={venue.address}
            brandColor={brandColor}
            primaryNavUrl={nav.primary.href}
            primaryNavLabel={nav.primary.label}
          />
          <a
            href={nav.primary.href}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-3 left-3 z-[450] inline-flex min-h-9 items-center gap-1.5 rounded-full bg-tf-inverse/90 px-3 text-xs font-bold text-tf-on-inverse shadow-sm backdrop-blur-xs hover:bg-tf-inverse"
          >
            <MapPin className="size-3.5" aria-hidden />
            <span>Navigate</span>
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </div>
      )}

      <div className="space-y-3 p-4">
        {nav ? (
          <a
            href={nav.primary.href}
            target="_blank"
            rel="noreferrer"
            className="group flex items-start justify-between gap-3 rounded-[var(--radius-md)] -m-1.5 p-1.5 transition-colors hover:bg-tf-surface-2"
          >
            <div className="min-w-0">
              <p className="font-bold text-tf-text group-hover:text-tf-accent-text">{venue.name}</p>
              {venue.address && <p className="mt-0.5 text-sm text-tf-text-2">{venue.address}</p>}
              {coords && (
                <p className="tf-num mt-1 text-xs text-tf-text-3">
                  {Math.abs(venue.lat).toFixed(4)}° {venue.lat >= 0 ? "N" : "S"},{" "}
                  {Math.abs(venue.lng).toFixed(4)}° {venue.lng >= 0 ? "E" : "W"}
                </p>
              )}
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-tf-accent-subtle text-tf-accent-text">
              <ArrowUpRight className="size-4" aria-hidden />
            </span>
          </a>
        ) : (
          <div>
            <p className="font-bold text-tf-text">{venue.name}</p>
            {venue.address && <p className="mt-0.5 text-sm text-tf-text-2">{venue.address}</p>}
          </div>
        )}

        {nav && (
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={nav.primary.href}
              target="_blank"
              rel="noreferrer"
              className="tf-btn tf-btn--primary min-h-11 flex-1 text-sm"
            >
              <MapPin aria-hidden />
              <span>{nav.primary.label}</span>
              <ArrowUpRight aria-hidden />
            </a>
            {nav.secondary.map((option) => (
              <a
                key={option.id}
                href={option.href}
                target="_blank"
                rel="noreferrer"
                className="tf-btn tf-btn--quiet min-h-11 text-sm"
              >
                <span>{option.label}</span>
                <ArrowUpRight aria-hidden />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
