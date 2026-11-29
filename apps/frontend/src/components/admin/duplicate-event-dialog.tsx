"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { type EventConfig, isoToZoned, zonedToIso } from "@hacktel/shared";
import { EditorDialog, sendJson } from "./editor-dialog";
import { Field, inputClass } from "./fields";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

/**
 * "Duplicate" on the admin event list (O-10): copies rooms, tracks, speakers and the
 * program into a new draft on a new date, without attendees or the archive.
 */
export function DuplicateEventButton({ event }: { event: EventConfig }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const from = isoToZoned(event.start, event.timezone);
  // Prefills stay within the API limits (name 120, slug 60) even for long originals.
  const [name, setName] = useState(`${event.name.slice(0, 120 - " (copy)".length).trimEnd()} (copy)`);
  const [slug, setSlug] = useState(`${event.slug.slice(0, 60 - "-copy".length).replace(/-+$/, "")}-copy`);
  const [slugTouched, setSlugTouched] = useState(false);
  const [date, setDate] = useState(from.date);
  const [time, setTime] = useState(from.time);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const err = (k: string) => errors[k] || undefined;
  const aria = (key: string, id: string) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${id}-error` : `${id}-hint`,
  });

  async function submit() {
    setErrors({});
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Name the new event";
    if (!slug.trim()) local.slug = "Choose an address";
    if (!date || !time) local.start = "Pick the new start";
    if (Object.keys(local).length) return setErrors(local);
    setBusy(true);
    const res = await sendJson(`/api/admin/events/${encodeURIComponent(event.slug)}/duplicate`, "POST", {
      name,
      slug,
      start: zonedToIso(date, time, event.timezone),
    });
    setBusy(false);
    // 409 marks the slug without a message; the toast already says why.
    if (!res.ok) return setErrors("slug" in res.errors && !res.errors.slug ? { ...res.errors, slug: "This address is already taken" } : res.errors);
    const created = (res.body as { event: EventConfig }).event;
    toast.success(`${created.name} created as a draft`);
    setOpen(false);
    router.push(`/admin/events/${created.slug}`);
  }

  return (
    <>
      <button type="button" className="tf-btn tf-btn--ghost" onClick={() => {
          setErrors({});
          setOpen(true);
        }}
      >
        <Copy aria-hidden /> Duplicate
      </button>
      {open && (
        <EditorDialog
          open={open}
          onOpenChange={setOpen}
          title={`Duplicate ${event.name}`}
          description="Copies settings, practical info, rooms, tracks, speakers and the program as a new draft. Attendees, registrations, photos, slides and announcements are not copied."
          busy={busy}
          saveLabel="Duplicate"
          onSubmit={submit}
        >
          <Field id="dup-name" label="Name" error={err("name")}>
            <input
              id="dup-name"
              required
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
              className={inputClass}
              {...aria("name", "dup-name")}
            />
          </Field>
          <Field id="dup-slug" label="Address" error={err("slug")} hint={`/e/${slug || "…"}`}>
            <input
              id="dup-slug"
              required
              maxLength={60}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              className={inputClass}
              {...aria("slug", "dup-slug")}
            />
          </Field>
          <div className="grid gap-4 min-[480px]:grid-cols-2">
            <Field id="dup-date" label="New start date" error={err("start")} hint={`Sessions move with it (${event.timezone}).`}>
              <input id="dup-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} {...aria("start", "dup-date")} />
            </Field>
            <Field id="dup-time" label="Start time">
              <input id="dup-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
            </Field>
          </div>
        </EditorDialog>
      )}
    </>
  );
}
