import type { EventConfig } from "@hacktel/shared";
import { osmUserAgent } from "./osm";

/**
 * Turns a venue address into map coordinates, so admins never have to type latitude/longitude.
 *
 * Default provider is OpenStreetMap Nominatim (no API key). Its usage policy asks for an
 * identifying User-Agent, at most one request per second and cached results, so we only call it
 * when an admin saves an event, queue calls one second apart and remember answers in memory.
 * `GEOCODER_URL=off` disables lookups (offline demos); any other value points at a
 * Nominatim-compatible `/search` endpoint.
 */

type Venue = EventConfig["venue"];
type Coordinates = { lat: number; lng: number };

const DEFAULT_URL = "https://nominatim.openstreetmap.org/search";
const TIMEOUT_MS = 5000;
const MIN_GAP_MS = 1000;

const cache = new Map<string, Coordinates | null>();
let queue: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;

function endpoint(): string | null {
  const configured = process.env.GEOCODER_URL?.trim();
  if (configured === "off") return null;
  return configured || DEFAULT_URL;
}

async function lookup(url: string, query: string): Promise<Coordinates | null> {
  const wait = lastCallAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallAt = Date.now();
  const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "1" });
  const res = await fetch(`${url}?${params}`, {
    headers: {
      "User-Agent": osmUserAgent(),
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Geocoder answered ${res.status}`);
  const [hit] = (await res.json()) as Array<{ lat?: string; lon?: string }>;
  const lat = Number(hit?.lat);
  const lng = Number(hit?.lon);
  if (!hit || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/** Coordinates for one free-text query: null when not found, undefined when the provider failed. */
async function search(query: string): Promise<Coordinates | null | undefined> {
  const url = endpoint();
  const q = query.trim().replace(/\s+/g, " ");
  if (!url || !q) return null;
  const key = `${url}|${q.toLowerCase()}`;
  if (cache.has(key)) return cache.get(key)!;
  const run = queue.then(() => lookup(url, q));
  queue = run.catch(() => undefined);
  try {
    const found = await run;
    cache.set(key, found);
    return found;
  } catch (err) {
    // Network errors are not cached, so the next save retries.
    console.warn(`Geocoding "${q}" failed:`, err instanceof Error ? err.message : err);
    return undefined;
  }
}

/** Coordinates for one free-text query, or null when it is not found or the provider fails. */
export async function geocode(query: string): Promise<Coordinates | null> {
  return (await search(query)) ?? null;
}

/**
 * Search texts from most to least precise: explicit place query, then the address, then name + address.
 * The venue name alone is never searched: "Main Hall" matches some random building somewhere.
 */
function queries(venue: Venue): string[] {
  const address = venue.address.trim();
  const candidates = [venue.placeQuery?.trim(), address, address ? `${venue.name}, ${address}` : undefined];
  return [...new Set(candidates.filter((q): q is string => Boolean(q)))];
}

async function locate(venue: Venue): Promise<Coordinates | null> {
  for (const q of queries(venue)) {
    const found = await search(q);
    if (found) return found;
    if (found === undefined) break; // provider down or slow: do not make the admin wait for more tries
  }
  return null;
}

const sameText = (a?: string, b?: string) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Fills in `lat`/`lng` from the address when they are missing, or when the address changed but the
 * coordinates sent are still the old ones (the form re-sends what it loaded). Coordinates the admin
 * typed in themselves always win.
 */
export async function withCoordinates<V extends Venue>(venue: V, previous?: Venue): Promise<V> {
  const hasCoords = venue.lat !== undefined && venue.lng !== undefined;
  const moved = previous !== undefined && (!sameText(venue.address, previous.address) || !sameText(venue.placeQuery, previous.placeQuery));
  const staleCoords = hasCoords && moved && venue.lat === previous?.lat && venue.lng === previous?.lng;
  if (hasCoords && !staleCoords) return venue;

  const found = await locate(venue);
  if (found) return { ...venue, ...found };
  // Not found: never keep the pin of the old address.
  const { lat: _lat, lng: _lng, ...rest } = venue;
  return rest as V;
}
