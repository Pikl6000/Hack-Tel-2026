"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, Save } from "lucide-react";
import { formatDate, photosAvailableUntil, type PhotoRetentionResponse } from "@hacktel/shared";
import { Input } from "@/components/ui/input";

/**
 * Organizer setting for how many days photos stay published after the event ends (`O-22c`, `#126`).
 * Kept in its own card so `/e/[slug]/admin/photos` stays conflict-free with `PhotoControl`.
 */
export function PhotoRetentionCard({
  slug,
  eventEnd,
  timezone,
  initialDays,
}: {
  slug: string;
  eventEnd: string;
  timezone: string;
  initialDays: number;
}) {
  const router = useRouter();
  const inputId = useId();
  const [daysRaw, setDaysRaw] = useState(String(initialDays));
  const [savedDays, setSavedDays] = useState(initialDays);
  const [busy, setBusy] = useState(false);

  const parsed = Number(daysRaw.trim());
  const valid = daysRaw.trim() !== "" && Number.isInteger(parsed) && parsed >= 0 && parsed <= 3650;
  const previewDays = valid ? parsed : savedDays;
  const untilLabel = formatDate(photosAvailableUntil({ end: eventEnd, timezone, photoRetentionDays: previewDays }), timezone);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) {
      toast.error("Enter whole days between 0 and 3650");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/photo-retention`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoRetentionDays: parsed }),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<PhotoRetentionResponse> & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      const next = body.photoRetentionDays ?? parsed;
      setSavedDays(next);
      setDaysRaw(String(next));
      toast.success("Photo retention saved");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save photo retention");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tf-card flex flex-col gap-4 p-6" aria-labelledby="retention-title">
      <div className="flex flex-col gap-1">
        <h2 id="retention-title" className="flex items-center gap-2 text-xl leading-[26px] font-bold">
          <CalendarClock aria-hidden className="size-5 text-tf-accent-text" /> Photo retention
        </h2>
        <p className="text-sm text-tf-text-2">
          Choose how many days after the event ends photos stay in the gallery before they expire and their files are removed.
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={inputId} className="text-sm font-semibold">
            Retention period (days)
          </label>
          <Input
            id={inputId}
            type="number"
            min={0}
            max={3650}
            step={1}
            value={daysRaw}
            onChange={(e) => setDaysRaw(e.target.value)}
            disabled={busy}
            className="min-h-11 w-36 tabular-nums"
          />
        </div>
        <button type="submit" className="tf-btn tf-btn--primary" disabled={busy || !valid || parsed === savedDays}>
          <Save aria-hidden /> {busy ? "Saving…" : "Save retention"}
        </button>
        <span className="text-sm text-tf-text-3">Available until {untilLabel}</span>
      </form>
    </section>
  );
}
