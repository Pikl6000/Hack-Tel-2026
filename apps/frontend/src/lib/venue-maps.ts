import type { EventConfig } from "@hacktel/shared";

export type Venue = EventConfig["venue"];
export type DevicePlatform = "ios" | "macos" | "other";

export type NavAppOption = {
  id: "google" | "apple" | "waze" | "custom";
  label: string;
  href: string;
};

export type VenueNavigation = {
  primary: NavAppOption;
  secondary: NavAppOption[];
};

export function hasCoordinates(venue: Venue): venue is Venue & { lat: number; lng: number } {
  return typeof venue.lat === "number" && Number.isFinite(venue.lat) && typeof venue.lng === "number" && Number.isFinite(venue.lng);
}

/**
 * Detects whether the current browser runs on iOS/iPadOS, macOS, or another OS.
 * Call inside useEffect so server and initial client markup stay identical.
 */
export function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && maxTouchPoints > 1)) {
    return "ios";
  }
  if (/Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(platform)) {
    return "macos";
  }
  return "other";
}

/**
 * Builds direct navigation links for Google Maps, Apple Maps and Waze from event venue data.
 * - iOS/iPadOS: primary Apple Maps, secondary Google Maps + Waze
 * - macOS: primary Google Maps, secondary Apple Maps + Waze
 * - Android / Windows / Linux: primary Google Maps, secondary Waze (Apple Maps hidden)
 */
export function getVenueNavigation(venue: Venue, platform: DevicePlatform): VenueNavigation | null {
  const coords = hasCoordinates(venue);
  const label = venue.name?.trim() || venue.address?.trim() || "Event venue";
  const fallbackQuery = venue.placeQuery?.trim() || [venue.name, venue.address].filter(Boolean).join(", ").trim();

  if (!coords && !fallbackQuery) {
    if (!venue.mapUrl) return null;
    return {
      primary: { id: "custom", label: "Maps", href: venue.mapUrl },
      secondary: [],
    };
  }

  const google: NavAppOption = {
    id: "google",
    label: "Google Maps",
    href: coords
      ? `https://www.google.com/maps/search/?api=1&query=${venue.lat},${venue.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`,
  };

  const apple: NavAppOption = {
    id: "apple",
    label: "Apple Maps",
    href: coords
      ? `https://maps.apple.com/?ll=${venue.lat},${venue.lng}&q=${encodeURIComponent(label)}`
      : `https://maps.apple.com/?q=${encodeURIComponent(fallbackQuery)}`,
  };

  const waze: NavAppOption = {
    id: "waze",
    label: "Waze",
    href: coords
      ? `https://waze.com/ul?ll=${venue.lat},${venue.lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(fallbackQuery)}&navigate=yes`,
  };

  const custom: NavAppOption[] = venue.mapUrl
    ? [{ id: "custom", label: "Custom map link", href: venue.mapUrl }]
    : [];

  if (platform === "ios") {
    return { primary: apple, secondary: [google, waze, ...custom] };
  }
  if (platform === "macos") {
    return { primary: google, secondary: [apple, waze, ...custom] };
  }
  return { primary: google, secondary: [waze, ...custom] };
}
