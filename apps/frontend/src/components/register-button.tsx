"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Clock, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RegistrationStatus } from "@hacktel/shared";

/**
 * TF agenda button. States: "Add to my agenda" (primary) · "In my agenda" (added)
 * · "Session full — join waitlist" (secondary) · "On waitlist" (amber) · "Checked in".
 */
export function RegisterButton({
  sessionId,
  status,
  loggedIn,
  slug,
  full,
  size = "md",
  block = true,
  className,
}: {
  sessionId: string;
  status?: RegistrationStatus;
  loggedIn: boolean;
  slug: string;
  full?: boolean;
  /** "lg" = 52 px (hero / sticky panel). Legacy "sm" | "default" map to md. */
  size?: "md" | "lg" | "sm" | "default";
  block?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!loggedIn) {
      router.push(`/e/${slug}/login?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    setBusy(true);
    try {
      if (status) {
        const res = await fetch(`/api/me/registrations?sessionId=${sessionId}`, { method: "DELETE" });
        if (!res.ok) throw new Error((await res.json()).error);
        toast(status === "waitlist" ? "You left the waitlist" : "Removed from your agenda");
      } else {
        const res = await fetch("/api/me/registrations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        if (body.registration.status === "waitlist") toast.warning("Session is full — you’re on the waitlist");
        else toast.success("Added to your agenda");
        if (body.conflicts?.length) {
          toast.warning(`Overlaps with ${body.conflicts.map((c: { title: string }) => `‘${c.title}’`).join(", ")}`);
        }
      }
      startTransition(() => router.refresh());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const loading = busy || pending;
  const cls = (variant: string) => cn("tf-btn", variant, size === "lg" && "tf-btn--lg", block && "tf-btn--block", className);

  if (status === "checked_in")
    return (
      <button type="button" className={cls("tf-btn--checked")} disabled aria-disabled>
        <Check /> Checked in
      </button>
    );
  if (status === "waitlist")
    return (
      <button type="button" className={cls("tf-btn--waitlisted")} onClick={toggle} disabled={loading} aria-label="On waitlist — leave waitlist">
        <Clock /> On waitlist · leave
      </button>
    );
  if (status === "going")
    return (
      <button type="button" className={cls("tf-btn--added")} onClick={toggle} disabled={loading} aria-pressed="true" aria-label="In my agenda — remove">
        <Check /> In my agenda
      </button>
    );
  if (full)
    return (
      <button type="button" className={cls("tf-btn--secondary")} onClick={toggle} disabled={loading}>
        <Clock /> Session full — join waitlist
      </button>
    );
  return (
    <button type="button" className={cls("tf-btn--primary")} onClick={toggle} disabled={loading}>
      <Plus /> Add to my agenda
    </button>
  );
}
