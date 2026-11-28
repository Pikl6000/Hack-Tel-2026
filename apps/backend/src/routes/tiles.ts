import { Hono } from "hono";
import { HttpError } from "../lib/http";
import { osmUserAgent } from "../lib/osm";

/**
 * Map tile proxy for the venue map: browser → /api/tiles/{z}/{x}/{y}.png → OpenStreetMap.
 *
 * tile.openstreetmap.org blocks requests without a Referer ("Access blocked" tiles), which is what
 * privacy-minded browsers, blockers and some networks send. Fetching server-side with our own
 * User-Agent and caching the result follows the OSM tile usage policy and works in every browser.
 * `MAP_TILE_URL` (with {z}/{x}/{y}) switches to another tile server for production traffic.
 */
export const tiles = new Hono();

const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const MAX_ZOOM = 19;
const MAX_CACHED = 1500; // ~20 kB each: a few tens of MB at most
const MAX_AGE = 7 * 24 * 3600; // OSM tiles change rarely; the policy asks for at least 7 days of caching

const cache = new Map<string, Uint8Array>();
const inFlight = new Map<string, Promise<Uint8Array>>();

async function fetchTile(z: number, x: number, y: number): Promise<Uint8Array> {
  const template = process.env.MAP_TILE_URL?.trim() || DEFAULT_TILE_URL;
  const url = template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  const res = await fetch(url, {
    headers: { "User-Agent": osmUserAgent(), Accept: "image/png,image/*" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
    throw new HttpError(503, `Map tile server answered ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function tile(z: number, x: number, y: number): Promise<Uint8Array> {
  const key = `${z}/${x}/${y}`;
  const hit = cache.get(key);
  if (hit) {
    // Refresh recency, so the least recently used tile is evicted first.
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  let pending = inFlight.get(key);
  if (!pending) {
    pending = fetchTile(z, x, y).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  const data = await pending;
  cache.set(key, data);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return data;
}

tiles.get("/:z/:x/:y", async (c) => {
  const match = /^(\d+)\.png$/.exec(c.req.param("y"));
  const z = Number(c.req.param("z"));
  const x = Number(c.req.param("x"));
  const y = Number(match?.[1]);
  const size = 2 ** z;
  const valid = match && Number.isInteger(z) && z >= 0 && z <= MAX_ZOOM && Number.isInteger(x) && x >= 0 && x < size && y < size;
  if (!valid) throw new HttpError(404, "Tile not found");
  try {
    const data = await tile(z, x, y);
    return c.body(data as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "image/png",
      "Cache-Control": `public, max-age=${MAX_AGE}`,
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, "Map tile server is not reachable");
  }
});
