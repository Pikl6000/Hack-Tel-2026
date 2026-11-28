"use client";

import type { Announcement } from "@hacktel/shared";
import { isoToZoned, zonedToIso } from "@hacktel/shared";
import { Field, inputClass, textareaClass } from "@/components/admin/fields";
import { cn } from "@/lib/utils";

export type AnnouncementStatus = "published" | "draft" | "scheduled";

export type AnnouncementDraft = {
  message: string;
  level: "info" | "warning";
  status: AnnouncementStatus;
  date: string;
  time: string;
  pinned: boolean;
};

export function newAnnouncementDraft(tz: string, now: Date): AnnouncementDraft {
  const { date, time } = isoToZoned(now.toISOString(), tz);
  return { message: "", level: "info", status: "published", date, time, pinned: false };
}

export function draftFromAnnouncement(a: Announcement, tz: string, now: Date): AnnouncementDraft {
  const when = isoToZoned(a.publishAt ?? now.toISOString(), tz);
  return {
    message: a.message,
    level: a.level,
    status: (a.status ?? "published") as AnnouncementStatus,
    date: when.date,
    time: when.time,
    pinned: a.pinned ?? false,
  };
}

/** Draft → API payload, or errors while the form is incomplete. */
export function toPayload(
  d: AnnouncementDraft,
  tz: string,
): { ok: true; payload: Record<string, unknown> } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!d.message.trim()) errors.message = "Write the announcement";
  let publishAt: string | undefined;
  if (d.status === "scheduled") {
    if (!d.date || !d.time) errors.publishAt = "Pick the date and time";
    else {
      try {
        publishAt = zonedToIso(d.date, d.time, tz);
      } catch {
        errors.publishAt = "Invalid date or time";
      }
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, payload: { message: d.message, level: d.level, status: d.status, publishAt, pinned: d.pinned } };
}

const tile = (on: boolean, tone: "plain" | "warning" = "plain") =>
  cn(
    "flex min-h-[60px] flex-col items-start justify-center gap-0.5 rounded-[12px] border-[1.5px] px-3.5 py-2.5 text-left",
    tone === "warning" ? "bg-tf-warning-bg text-tf-warning-text" : "bg-tf-surface text-tf-text",
    on ? (tone === "warning" ? "border-tf-warning-icon" : "border-tf-text") : tone === "warning" ? "border-tf-warning-line" : "border-tf-line-strong",
  );

/** Message, type, when and pinned — shared by the composer and the edit dialog. */
export function AnnouncementFields({
  value,
  onChange,
  tz,
  errors,
  idPrefix = "ann",
}: {
  value: AnnouncementDraft;
  onChange: (next: AnnouncementDraft) => void;
  tz: string;
  errors: Record<string, string>;
  idPrefix?: string;
}) {
  const set =
    <K extends keyof AnnouncementDraft>(key: K) =>
    (v: AnnouncementDraft[K]) =>
      onChange({ ...value, [key]: v });
  const err = (k: string) => errors[k] || undefined;
  const aria = (key: string, id: string) => ({
    "aria-invalid": err(key) ? true : undefined,
    "aria-describedby": err(key) ? `${id}-error` : undefined,
  });

  return (
    <>
      <fieldset className="grid grid-cols-2 gap-2.5">
        <legend className="mb-2 text-sm font-bold">Type</legend>
        <button type="button" aria-pressed={value.level === "info"} onClick={() => set("level")("info")} className={tile(value.level === "info")}>
          <strong className="text-[15px]">Info</strong>
          <span className="text-[13px] text-tf-text-2">Shown in the feed</span>
        </button>
        <button type="button" aria-pressed={value.level === "warning"} onClick={() => set("level")("warning")} className={tile(value.level === "warning", "warning")}>
          <strong className="text-[15px]">Important</strong>
          <span className="text-[13px]">Amber banner for everyone</span>
        </button>
      </fieldset>

      <Field id={`${idPrefix}-body`} label="Message" error={err("message")}>
        <div className="flex flex-col gap-1.5">
          <textarea
            id={`${idPrefix}-body`}
            required
            maxLength={500}
            rows={3}
            placeholder="‘Zero trust in practice’ has moved to Room Beta, 1st floor."
            value={value.message}
            onChange={(e) => set("message")(e.target.value)}
            className={textareaClass}
            {...aria("message", `${idPrefix}-body`)}
          />
          <span className="self-end text-xs text-tf-text-3 tabular-nums">{value.message.length}/500</span>
        </div>
      </Field>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2 text-sm font-bold">When</legend>
        <div className="grid gap-2.5 min-[480px]:grid-cols-3">
          <button type="button" aria-pressed={value.status === "published"} onClick={() => set("status")("published")} className={tile(value.status === "published")}>
            <strong className="text-[14px]">Publish now</strong>
            <span className="text-[12px] text-tf-text-2">Visible right away</span>
          </button>
          <button type="button" aria-pressed={value.status === "scheduled"} onClick={() => set("status")("scheduled")} className={tile(value.status === "scheduled")}>
            <strong className="text-[14px]">Schedule</strong>
            <span className="text-[12px] text-tf-text-2">Appears at a set time</span>
          </button>
          <button type="button" aria-pressed={value.status === "draft"} onClick={() => set("status")("draft")} className={tile(value.status === "draft")}>
            <strong className="text-[14px]">Save as draft</strong>
            <span className="text-[12px] text-tf-text-2">Only organizers see it</span>
          </button>
        </div>
        {value.status === "scheduled" && (
          <div className="grid grid-cols-[1.4fr_1fr] gap-3">
            <Field id={`${idPrefix}-date`} label="Date" error={err("publishAt")}>
              <input
                id={`${idPrefix}-date`}
                type="date"
                required
                value={value.date}
                onChange={(e) => set("date")(e.target.value)}
                className={inputClass}
                {...aria("publishAt", `${idPrefix}-date`)}
              />
            </Field>
            <Field id={`${idPrefix}-time`} label="Time" hint={`Event time (${tz})`}>
              <input
                id={`${idPrefix}-time`}
                type="time"
                required
                step={300}
                value={value.time}
                onChange={(e) => set("time")(e.target.value)}
                className={inputClass}
                {...aria("publishAt", `${idPrefix}-date`)}
              />
            </Field>
          </div>
        )}
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[12px] bg-tf-surface-2 px-3.5 py-3 text-[14px]">
        <input
          type="checkbox"
          checked={value.pinned}
          onChange={(e) => set("pinned")(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
        />
        <span>
          <span className="font-semibold">Pin to the top</span>
          <span className="block text-[13px] text-tf-text-2">Pinned announcements stay above the rest of the feed.</span>
        </span>
      </label>
    </>
  );
}

/** Where an announcement stands: live, draft or scheduled with its time. */
export function AnnouncementStatusBadge({ a, tz, now }: { a: Announcement; tz: string; now: Date }) {
  const status = a.status ?? "published";
  if (status === "draft") return <span className="tf-badge tf-badge--outline tf-badge--pill">Draft</span>;
  if (status === "scheduled" && (!a.publishAt || Date.parse(a.publishAt) > now.getTime())) {
    const { date, time } = isoToZoned(a.publishAt ?? a.createdAt, tz);
    return (
      <span className="tf-badge tf-badge--wait tf-badge--pill">
        Scheduled · {date} {time}
      </span>
    );
  }
  return <span className="tf-badge tf-badge--checked tf-badge--pill">Live</span>;
}
