"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Video } from "lucide-react";
import { AnnouncementFields, newAnnouncementDraft, toPayload, type AnnouncementDraft } from "./announcements/announcement-fields";

/** Organizer composer: type, message, when (now / scheduled / draft), pin, one primary action. */
export function AnnouncementForm({ slug, eventName, timezone, now }: { slug: string; eventName?: string; timezone: string; now: Date }) {
  const router = useRouter();
  const [draft, setDraft] = useState<AnnouncementDraft>(() => newAnnouncementDraft(timezone, now));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const labels = { published: "Publish announcement", scheduled: "Schedule announcement", draft: "Save draft" } as const;

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const result = toPayload(draft, timezone);
        if (!result.ok) return setErrors(result.errors);
        setErrors({});
        setBusy(true);
        try {
          const res = await fetch(`/api/events/${slug}/announcements`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(result.payload),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            toast.error(body.error ?? "Could not save the announcement");
            return;
          }
          toast.success(
            draft.status === "draft" ? "Draft saved" : draft.status === "scheduled" ? "Announcement scheduled" : "Announcement published",
          );
          setDraft(newAnnouncementDraft(timezone, now));
          router.refresh();
        } catch {
          toast.error("Could not reach the server");
        } finally {
          setBusy(false);
        }
      }}
    >
      <AnnouncementFields value={draft} onChange={setDraft} tz={timezone} errors={errors} idPrefix="ann" />

      <p className="flex items-start gap-2.5 rounded-[12px] bg-tf-teams-bg px-3.5 py-3 text-[13px] leading-[18px] text-tf-teams-text">
        <Video className="mt-px size-4 shrink-0" aria-hidden />
        <span>
          With Microsoft 365 connected, this also posts to the <strong>{eventName ?? "event"}</strong> channel in Teams.
        </span>
      </p>

      <button type="submit" className="tf-btn tf-btn--primary tf-btn--block min-h-12" disabled={busy}>
        <Send aria-hidden /> {busy ? "Saving…" : labels[draft.status]}
      </button>
    </form>
  );
}
