"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { EyeOff, Globe } from "lucide-react";
import type { EventStatus } from "@hacktel/shared";
import { Badge } from "@/components/ui/badge";

/**
 * Admin toggle between Draft (hidden from attendees) and Published (public).
 * Uses PATCH /api/admin/events/:slug/status so it does not touch unsaved form fields.
 */
export function EventStatusToggle({ slug, status }: { slug: string; status: EventStatus }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const isDraft = status === "draft";

  async function setStatus(next: EventStatus) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/events/${encodeURIComponent(slug)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error((body as { error?: string }).error ?? "Could not change event status");
        return;
      }
      toast.success(
        next === "published"
          ? "Event published — now visible to attendees"
          : "Event moved to draft — hidden from attendees",
      );
      router.refresh();
    } catch {
      toast.error("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[16px] border px-4 py-3 ${
        isDraft ? "border-tf-warning-line bg-tf-warning-bg" : "border-tf-line bg-tf-surface"
      }`}
      role="status"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {isDraft ? (
          <Badge variant="outline" className="border-tf-warning-line bg-tf-surface text-tf-warning-text font-semibold">
            Draft
          </Badge>
        ) : (
          <Badge variant="outline" className="border-tf-success-line bg-tf-success-bg text-tf-success-text font-semibold">
            {status === "archived" ? "Archived" : "Published"}
          </Badge>
        )}
        <span className={`text-sm ${isDraft ? "font-medium text-tf-warning-text" : "text-tf-text-2"}`}>
          {isDraft
            ? "Hidden from attendees. Only platform admins and this event’s organizers can preview it."
            : "Visible to attendees on the public event page."}
        </span>
      </div>
      {isDraft ? (
        <button
          type="button"
          className="tf-btn tf-btn--primary"
          disabled={busy}
          onClick={() => void setStatus("published")}
        >
          <Globe aria-hidden /> {busy ? "Publishing…" : "Publish event"}
        </button>
      ) : (
        <button
          type="button"
          className="tf-btn tf-btn--secondary"
          disabled={busy}
          onClick={() => void setStatus("draft")}
        >
          <EyeOff aria-hidden /> {busy ? "Moving…" : "Move to draft"}
        </button>
      )}
    </div>
  );
}
