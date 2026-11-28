/** TECH FORWARD track keys used by `data-track` (sets --track, --track-text, --track-tint). */
export type TrackKey = "ai" | "cloud" | "sec" | "product" | "none";

const KEYS: TrackKey[] = ["ai", "cloud", "sec", "product"];

/**
 * "tr-ai" → "ai". A missing track is "none" (neutral grey). Unknown IDs (another
 * event, SharePoint IDs …) get a stable colour by hashing the ID onto the four
 * track palettes, so a future event still shows distinct track colours.
 */
export function trackKey(trackId?: string | null): TrackKey {
  if (!trackId) return "none";
  const k = trackId.replace(/^tr-/, "") as TrackKey;
  if (KEYS.includes(k)) return k;
  let h = 0;
  for (const ch of trackId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return KEYS[h % KEYS.length];
}

/** Initials for avatars: "Jana Nováková" → "JN". */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Capacity level per the design system: ok < 70 %, busy 70–89 %, full ≥ 90 %. */
export function capacityLevel(going: number, capacity: number): "ok" | "busy" | "full" {
  const pct = going / Math.max(1, capacity);
  return pct >= 0.9 ? "full" : pct >= 0.7 ? "busy" : "ok";
}

export const capacityLabel = (going: number, capacity: number) =>
  going >= capacity ? "Full" : { ok: "Seats available", busy: "Filling up", full: "Almost full" }[capacityLevel(going, capacity)];
