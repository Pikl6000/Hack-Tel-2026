import { HttpError } from "../lib/http";

/**
 * Sliding-window limiter for AI calls, per key (attendee id). In memory, per
 * process, on the real clock (not the demo clock), so demo time travel never
 * resets it. Throws a 429 HttpError when the key is over the limit.
 */
export function createRateLimiter(limit: number, windowMs: number, message = "Too many AI requests, please wait a moment") {
  const hits = new Map<string, number[]>();
  return function check(key: string) {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) throw new HttpError(429, message);
    recent.push(now);
    hits.set(key, recent);
    // Keep the map small: drop keys with no recent calls now and then.
    if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  };
}
