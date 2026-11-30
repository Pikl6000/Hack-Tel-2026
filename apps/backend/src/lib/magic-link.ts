import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { MagicLinkSentResponse } from "@hacktel/shared";
import { data } from "../data";
import type { AuthIdentity } from "../data/adapter";
import { ADMIN_COOKIE, HttpError, SESSION_COOKIE, authNow } from "./http";
import { sendSignInMail } from "./mail";
import { hashToken, newToken } from "./tokens";

import { AUTH_SESSION_SECONDS, MAGIC_LINK_MINUTES, MAGIC_LINK_TTL_MS, authMailLimits, signInBaseUrl } from "./auth-config";

/** Reserve before attendee lookup/creation: rotating addresses/events cannot bypass the global ceiling. */
export async function reserveSignInMail(email: string) {
  if (!await data.reserveAuthMail(hashToken(email.trim().toLowerCase()), authMailLimits())) {
    throw new HttpError(429, "Too many sign-in requests. Please try again later.");
  }
}

export function requireSignInConfirmation(c: Context) {
  const origin = c.req.header("origin");
  if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
      c.req.header("sec-fetch-site") === "cross-site" || (origin && origin !== signInBaseUrl().origin)) {
    throw new HttpError(403, "Confirm sign-in from the event website.");
  }
}

export function safeNext(raw: string | undefined, fallback: string, admin = false) {
  if (!raw || /[\\\x00-\x20\x7f]/.test(raw) || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (admin && raw !== "/admin" && !raw.startsWith("/admin/")) return fallback;
  return raw;
}

export async function requestMagicLink(c: Context, identity: AuthIdentity, email: string, next: string) {
  // Use configured frontend origin, never attacker-supplied Host/forwarding headers.
  const base = signInBaseUrl();
  const token = newToken();
  const hash = hashToken(token);
  const url = new URL("/auth/verify", base);
  url.hash = new URLSearchParams({ token }).toString();
  const now = authNow();
  await data.storeMagicLink({ ...identity, hash, next, expiresAt: now + MAGIC_LINK_TTL_MS }, now);
  try {
    await sendSignInMail(email, url.toString());
  } catch (error) {
    await data.deleteMagicLink(hash);
    throw error;
  }
  return c.json({ sent: true, expiresInMinutes: MAGIC_LINK_MINUTES } satisfies MagicLinkSentResponse, 202);
}

/**
 * True when the public app is served over HTTPS.
 * Keeps `Secure` whenever `FRONTEND_URL`, the browser `Origin`, or `X-Forwarded-Proto` is HTTPS
 * (even when an internal proxy hop between TLS terminator and Next.js uses plain HTTP),
 * while allowing plain-HTTP local / Docker runs without dropping the cookie in Safari or LAN browsers.
 */
function isHttpsCookie(c: Context): boolean {
  try {
    if (signInBaseUrl().protocol === "https:") return true;
  } catch {
    return process.env.NODE_ENV === "production";
  }
  const origin = c.req.header("origin");
  if (origin?.startsWith("https://")) return true;
  const forwarded = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return forwarded === "https";
}

export async function issueSession(c: Context, identity: AuthIdentity) {
  const token = newToken();
  const now = authNow();
  await data.createAuthSession({ kind: identity.kind, id: identity.id, hash: hashToken(token), expiresAt: now + AUTH_SESSION_SECONDS * 1000 }, now);
  setCookie(c, identity.kind === "admin" ? ADMIN_COOKIE : SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "Lax", secure: isHttpsCookie(c), path: "/", maxAge: AUTH_SESSION_SECONDS,
  });
}

export async function endSession(c: Context, cookie: string) {
  const token = getCookie(c, cookie);
  if (token) await data.deleteAuthSession(hashToken(token));
  deleteCookie(c, cookie, { path: "/", secure: isHttpsCookie(c) });
  return c.json({ ok: true });
}
