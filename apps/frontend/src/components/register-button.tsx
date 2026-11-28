"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Clock, Plus } from "lucide-react";
import { useT } from "@/components/i18n";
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
  const { t } = useT();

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
        toast(status === "waitlist" ? t("reg.toastLeftWaitlist") : t("reg.toastRemoved"));
      } else {
        const res = await fetch("/api/me/registrations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        if (body.registration.status === "waitlist") toast.warning(t("reg.toastWaitlisted"));
        else toast.success(t("reg.toastAdded"));
        if (body.conflicts?.length) {
          toast.warning(t("reg.toastOverlap", { titles: body.conflicts.map((c: { title: string }) => `‘${c.title}’`).join(", ") }));
        }
      }
      startTransition(() => router.refresh());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("reg.toastError"));
    } finally {
      setBusy(false);
    }
  }

  const loading = busy || pending;
  const cls = (variant: string) => cn("tf-btn", variant, size === "lg" && "tf-btn--lg", block && "tf-btn--block", className);

  if (status === "checked_in")
    return (
      <button type="button" className={cls("tf-btn--checked")} disabled aria-disabled>
        <Check /> {t("reg.checkedIn")}
      </button>
    );
  if (status === "waitlist")
    return (
      <button type="button" className={cls("tf-btn--waitlisted")} onClick={toggle} disabled={loading} aria-label={t("reg.waitlistLabel")}>
        <Clock /> {t("reg.waitlist")}
      </button>
    );
  if (status === "going")
    return (
      <button type="button" className={cls("tf-btn--added")} onClick={toggle} disabled={loading} aria-pressed="true" aria-label={t("reg.addedLabel")}>
        <Check /> {t("reg.added")}
      </button>
    );
  if (full)
    return (
      <button type="button" className={cls("tf-btn--secondary")} onClick={toggle} disabled={loading}>
        <Clock /> {t("reg.full")}
      </button>
    );
  return (
    <button type="button" className={cls("tf-btn--primary")} onClick={toggle} disabled={loading}>
      <Plus /> {t("reg.add")}
    </button>
  );
}
