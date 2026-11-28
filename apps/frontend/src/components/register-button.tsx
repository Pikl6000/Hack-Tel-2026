"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Clock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RegistrationStatus } from "@hacktel/shared";

export function RegisterButton({
  sessionId,
  status,
  loggedIn,
  slug,
  full,
  size = "sm",
}: {
  sessionId: string;
  status?: RegistrationStatus;
  loggedIn: boolean;
  slug: string;
  full?: boolean;
  size?: "sm" | "default" | "lg";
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
        toast("Removed from your agenda");
      } else {
        const res = await fetch("/api/me/registrations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        if (body.registration.status === "waitlist") toast.warning("Session is full — you're on the waitlist");
        else toast.success("Added to your agenda");
        if (body.conflicts?.length) {
          toast.warning(`Overlaps with: ${body.conflicts.map((c: { title: string }) => c.title).join(", ")}`);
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
  if (status === "checked_in")
    return (
      <Button size={size} variant="secondary" disabled>
        <Check /> Checked in
      </Button>
    );
  if (status === "waitlist")
    return (
      <Button size={size} variant="outline" onClick={toggle} disabled={loading}>
        <Clock /> Waitlist · leave
      </Button>
    );
  if (status === "going")
    return (
      <Button size={size} variant="secondary" onClick={toggle} disabled={loading}>
        <Check /> In my agenda
      </Button>
    );
  return (
    <Button size={size} onClick={toggle} disabled={loading}>
      <Plus /> {full ? "Join waitlist" : "Add"}
    </Button>
  );
}
