"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";

/**
 * Shown on `/e/[slug]/admin/*` when a user is signed in to the event as a regular
 * attendee/speaker (not an organizer and not a platform admin). Replaces the old
 * silent redirect to `/e/[slug]/login`, which caused an infinite sign-in loop.
 */
export function OrganizerOnly({
  slug,
  eventName,
  name,
  email,
  role,
  next,
}: {
  slug: string;
  eventName: string;
  name: string;
  email: string;
  role: string;
  next: string;
}) {
  const [busy, setBusy] = useState(false);

  async function switchAccount() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.assign(`/e/${encodeURIComponent(slug)}/login?next=${encodeURIComponent(next)}`);
    }
  }

  return (
    <div className="tf-container flex justify-center py-10 min-[900px]:py-16">
      <section className="tf-card flex w-full max-w-[520px] flex-col gap-5 p-6" aria-labelledby="organizer-only-title">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-tf-warning-bg text-tf-warning-text">
            <ShieldAlert className="size-6" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <h1 id="organizer-only-title" className="text-[24px] leading-[30px] font-extrabold tracking-[-0.02em]">
              Organizers only
            </h1>
            <p className="text-sm text-tf-text-2">
              You are signed in to <strong>{eventName}</strong> as <strong>{name}</strong> ({email}), which has the{" "}
              <strong className="capitalize">{role}</strong> role.
            </p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-tf-text-2">
          Sign in with an organizer account for this event, or sign in as a platform admin to manage {eventName}.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="tf-btn tf-btn--primary" disabled={busy} onClick={switchAccount}>
            <LogOut aria-hidden /> {busy ? "Signing out…" : "Switch account"}
          </button>
          <Link href={`/admin/login?next=${encodeURIComponent(`/admin/events/${slug}`)}`} className="tf-btn tf-btn--secondary">
            <ShieldCheck aria-hidden /> Platform admin sign in
          </Link>
          <Link href={`/e/${encodeURIComponent(slug)}`} className="tf-btn tf-btn--ghost">
            <ArrowLeft aria-hidden /> Back to event
          </Link>
        </div>
      </section>
    </div>
  );
}
