import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { AdminMeResponse } from "@hacktel/shared";
import { api } from "@/lib/api";

export const loadAdmin = cache(async () => (await api<AdminMeResponse>("/api/admin/me")).admin);

/** Signed-in platform admin, or a redirect to /admin/login (back to `next` afterwards). */
export async function requireAdminPage(next: string) {
  const admin = await loadAdmin();
  if (!admin) redirect(`/admin/login?next=${encodeURIComponent(next)}`);
  return admin;
}
