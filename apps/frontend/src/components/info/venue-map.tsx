"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { detectDevicePlatform, getVenueNavigation, hasCoordinates, type DevicePlatform, type Venue } from "@/lib/venue-maps";

const VenueMapCanvas = dynamic(() => import("./venue-map-canvas"), {
  ssr: false,
  loading: () => <MapLoading />,
});

function MapLoading() {
  const { t } = useT();
  return (
    <div
      className="flex h-[240px] w-full items-center justify-center bg-tf-surface-2 text-sm text-tf-text-3 min-[900px]:h-[280px]"
      aria-label={t("map.loading")}
    >
      {t("map.loading")}…
    </div>
  );
}

type Props = {
  venue: Venue;
  brandColor: string;
};

/**
 * Interactive Leaflet venue map card with a custom branded pin.
 * Navigation app buttons live once in the page hero alongside the venue name and address.
 */
export function VenueMapCard({ venue, brandColor }: Props) {
  const [platform, setPlatform] = useState<DevicePlatform>("other");

  useEffect(() => {
    setPlatform(detectDevicePlatform());
  }, []);

  const nav = getVenueNavigation(venue, platform);
  if (!hasCoordinates(venue) || !nav) return null;

  return (
    <div className="tf-card overflow-hidden p-0">
      <div className="relative isolate overflow-hidden">
        <VenueMapCanvas
          lat={venue.lat}
          lng={venue.lng}
          name={venue.name}
          address={venue.address}
          brandColor={brandColor}
          primaryNavUrl={nav.primary.href}
          primaryNavLabel={nav.primary.label}
        />
      </div>
    </div>
  );
}
