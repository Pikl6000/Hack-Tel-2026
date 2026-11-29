import { HttpError } from "./http";

export const MAGIC_LINK_MINUTES = 15;
export const MAGIC_LINK_TTL_MS = MAGIC_LINK_MINUTES * 60_000;
export const AUTH_SESSION_SECONDS = 14 * 86400;
export const AUTH_MAIL_WINDOW_MS = 15 * 60_000;

function limit(name: string, fallback: number) {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) {
    throw new HttpError(503, "E-mail sign-in limits are not configured correctly.");
  }
  return value;
}

export function authMailLimits() {
  return {
    perEmail: limit("AUTH_MAIL_EMAIL_LIMIT", 20),
    total: limit("AUTH_MAIL_GLOBAL_LIMIT", 300),
    windowMs: AUTH_MAIL_WINDOW_MS,
  };
}

export function signInBaseUrl() {
  const raw = process.env.FRONTEND_URL?.trim() || undefined;
  if (!raw && process.env.NODE_ENV === "production") {
    throw new HttpError(503, "E-mail sign-in is not configured. Contact the organizer.");
  }
  // FRONTEND_URL allows comma-separated CORS origins (env.ts); validate every entry and use the first as public base URL.
  const origins = raw ? raw.split(",").map((s) => s.trim()) : ["http://localhost:3000"];
  try {
    let primary: URL | undefined;
    for (const entry of origins) {
      const url = new URL(entry);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
      primary ??= url;
    }
    if (!primary) throw new Error();
    return primary;
  } catch {
    throw new HttpError(503, "E-mail sign-in is not configured. Contact the organizer.");
  }
}
