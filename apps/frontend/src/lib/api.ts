import "server-only";
import { cookies } from "next/headers";
import type { ApiError } from "@hacktel/shared";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

export class BackendError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Server-side call to the backend API. Forwards the browser's cookies so the
 * backend knows who is signed in (and the demo clock).
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const cookieHeader = (await cookies())
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init?.headers ?? {}), cookie: cookieHeader },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: res.statusText }))) as ApiError;
    throw new BackendError(res.status, body.error);
  }
  return res.json() as Promise<T>;
}
