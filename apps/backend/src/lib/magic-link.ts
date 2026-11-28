import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { MagicLinkSentResponse } from "@hacktel/shared";
import { data } from "../data";
import type { AuthIdentity } from "../data/adapter";
import { ADMIN_COOKIE, HttpError, SESSION_COOKIE, getNow } from "./http";
import { sendSignInMail } from "./mail";
import { hashToken, newToken } from "./tokens";

const MINUTES = 15;
const SESSION_SECONDS = 14 * 86400;

export function safeNext(raw: string | undefined, fallback: string, admin = false) {
  if (!raw || /[\\\x00-\x20\x7f]/.test(raw) || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (admin && raw !== "/admin" && !raw.startsWith("/admin/")) return fallback;
  return raw;
}

export async function requestMagicLink(c: Context, identity: AuthIdentity, email: string, next: string) {
  // Use configured frontend origin, never attacker-supplied Host/forwarding headers.
  const base = new URL(process.env.FRONTEND_URL ?? "http://localhost:3000");
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) {
    throw new HttpError(503, "E-mail sign-in is not configured. Contact the organizer.");
  }
  const token = newToken();
  const hash = hashToken(token);
  const url = new URL("/auth/verify", base);
  url.hash = new URLSearchParams({ token }).toString();
  if (!await data.storeMagicLink({ ...identity, hash, next, expiresAt: getNow(c).now.getTime() + MINUTES * 60_000 })) {
    throw new HttpError(429, "Too many sign-in e-mails. Please wait 15 minutes before trying again.");
  }
  try {
    await sendSignInMail(email, url.toString());
  } catch (error) {
    await data.deleteMagicLink(hash);
    throw error;
  }
  return c.json({ sent: true, expiresInMinutes: MINUTES } satisfies MagicLinkSentResponse, 202);
}

export async function issueSession(c: Context, identity: AuthIdentity) {
  const token = newToken();
  await data.createAuthSession({ kind: identity.kind, id: identity.id, hash: hashToken(token), expiresAt: getNow(c).now.getTime() + SESSION_SECONDS * 1000 });
  setCookie(c, identity.kind === "admin" ? ADMIN_COOKIE : SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "Lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_SECONDS,
  });
}

export async function endSession(c: Context, cookie: string) {
  const token = getCookie(c, cookie);
  if (token) await data.deleteAuthSession(hashToken(token));
  deleteCookie(c, cookie, { path: "/" });
  return c.json({ ok: true });
}
