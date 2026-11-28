"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Room, Speaker, Track } from "@hacktel/shared";
import { EditorDialog, sendJson } from "./editor-dialog";
import { Field, inputClass, textareaClass } from "./fields";

type DialogProps<T> = {
  slug: string;
  item?: T | null;
  /** How many sessions use the item; deleting is blocked by the API while > 0. */
  usage: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Shared save/delete flow of the three small editors. */
function useCrud(slug: string, kind: "rooms" | "tracks" | "speakers", itemId: string | undefined, onOpenChange: (o: boolean) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const base = `/api/events/${slug}/${kind}`;

  async function save(payload: unknown, done: string) {
    setBusy(true);
    const res = await sendJson(itemId ? `${base}/${itemId}` : base, itemId ? "PUT" : "POST", payload);
    setBusy(false);
    if (!res.ok) return setErrors(res.errors);
    toast.success(done);
    onOpenChange(false);
    router.refresh();
  }
  async function remove(done: string) {
    if (!itemId) return;
    setBusy(true);
    const res = await sendJson(`${base}/${itemId}`, "DELETE");
    setBusy(false);
    if (!res.ok) return;
    toast.success(done);
    onOpenChange(false);
    router.refresh();
  }
  const aria = (key: string, id: string) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${id}-error` : `${id}-hint`,
  });
  return { busy, errors, setErrors, save, remove, aria, err: (k: string) => errors[k] || undefined };
}

const sessionsLabel = (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`;
const inUse = (name: string, usage: number) =>
  usage > 0 ? `${name} is used by ${sessionsLabel(usage)}. Move those sessions first, then delete.` : undefined;

/* ---------- Room ---------- */

export function RoomDialog({ slug, item, usage, open, onOpenChange }: DialogProps<Room>) {
  const [name, setName] = useState(item?.name ?? "");
  const [capacity, setCapacity] = useState(item ? String(item.capacity) : "");
  const [floor, setFloor] = useState(item?.floor ?? "");
  const crud = useCrud(slug, "rooms", item?.id, onOpenChange);
  const blocked = inUse(item?.name ?? "", usage);

  function submit() {
    const seats = Number(capacity);
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Name the room";
    if (!Number.isInteger(seats) || seats < 1) local.capacity = "Use a whole number of seats";
    if (Object.keys(local).length) return crud.setErrors(local);
    crud.save({ name, capacity: seats, floor }, item ? "Room saved" : `${name.trim()} added`);
  }

  return (
    <EditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? "Edit room" : "New room"}
      busy={crud.busy}
      onSubmit={submit}
      onDelete={item && !blocked ? () => crud.remove(`${item.name} deleted`) : undefined}
      deleteWarning={`Delete ${item?.name}?`}
    >
      <Field id="ro-name" label="Name" error={crud.err("name")}>
        <input id="ro-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} {...crud.aria("name", "ro-name")} />
      </Field>
      <div className="grid gap-4 min-[480px]:grid-cols-2">
        <Field id="ro-cap" label="Seats" error={crud.err("capacity")} hint="Default seat limit for sessions here.">
          <input id="ro-cap" type="number" inputMode="numeric" min={1} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className={inputClass} {...crud.aria("capacity", "ro-cap")} />
        </Field>
        <Field id="ro-floor" label="Floor" error={crud.err("floor")} hint="Optional, e.g. Floor 1.">
          <input id="ro-floor" maxLength={60} value={floor} onChange={(e) => setFloor(e.target.value)} className={inputClass} {...crud.aria("floor", "ro-floor")} />
        </Field>
      </div>
      {blocked && <p className="text-[13px] text-tf-text-3">{blocked}</p>}
    </EditorDialog>
  );
}

/* ---------- Track ---------- */

const TRACK_COLORS = ["#e20074", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626", "#4b5563"];

export function TrackDialog({ slug, item, usage, open, onOpenChange }: DialogProps<Track>) {
  const [name, setName] = useState(item?.name ?? "");
  const [color, setColor] = useState(item?.color ?? TRACK_COLORS[0]);
  const crud = useCrud(slug, "tracks", item?.id, onOpenChange);
  const blocked = inUse(item?.name ?? "", usage);

  function submit() {
    if (!name.trim()) return crud.setErrors({ name: "Name the track" });
    crud.save({ name, color }, item ? "Track saved" : `${name.trim()} added`);
  }

  return (
    <EditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? "Edit track" : "New track"}
      description="Tracks group sessions by topic, so attendees can filter the agenda."
      busy={crud.busy}
      onSubmit={submit}
      onDelete={item && !blocked ? () => crud.remove(`${item.name} deleted`) : undefined}
      deleteWarning={`Delete ${item?.name}?`}
    >
      <Field id="tk-name" label="Name" error={crud.err("name")}>
        <input id="tk-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} {...crud.aria("name", "tk-name")} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-bold">Colour</legend>
        <div className="flex flex-wrap items-center gap-2">
          {TRACK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={color.toLowerCase() === c}
              onClick={() => setColor(c)}
              className="size-11 rounded-full border-[3px] border-tf-surface ring-2 ring-transparent aria-pressed:ring-tf-text"
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            aria-label="Custom colour"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-11 w-14 cursor-pointer rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface p-1"
          />
        </div>
        {crud.err("color") && <span className="text-[13px] font-semibold text-tf-warning-text">{crud.err("color")}</span>}
      </fieldset>
      {blocked && <p className="text-[13px] text-tf-text-3">{blocked}</p>}
    </EditorDialog>
  );
}

/* ---------- Speaker ---------- */

export function SpeakerDialog({ slug, item, usage, open, onOpenChange }: DialogProps<Speaker>) {
  const [f, setF] = useState({
    name: item?.name ?? "",
    title: item?.title ?? "",
    company: item?.company ?? "",
    country: item?.country ?? "",
    bio: item?.bio ?? "",
    photoUrl: item?.photoUrl ?? "",
  });
  const crud = useCrud(slug, "speakers", item?.id, onOpenChange);
  const blocked = usage > 0 ? `${item?.name} speaks in ${sessionsLabel(usage)}. Remove them from those sessions first, then delete.` : undefined;
  const on = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [key]: e.target.value }));

  function submit() {
    if (!f.name.trim()) return crud.setErrors({ name: "Enter the speaker’s name" });
    crud.save(f, item ? "Speaker saved" : `${f.name.trim()} added`);
  }

  return (
    <EditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? "Edit speaker" : "New speaker"}
      description="Shown on the Speakers page and on each of their sessions."
      busy={crud.busy}
      onSubmit={submit}
      onDelete={item && !blocked ? () => crud.remove(`${item.name} deleted`) : undefined}
      deleteWarning={`Delete ${item?.name}?`}
    >
      <Field id="spk-name" label="Name" error={crud.err("name")}>
        <input id="spk-name" required maxLength={100} value={f.name} onChange={on("name")} className={inputClass} {...crud.aria("name", "spk-name")} />
      </Field>
      <div className="grid gap-4 min-[480px]:grid-cols-2">
        <Field id="spk-title" label="Job title" error={crud.err("title")}>
          <input id="spk-title" maxLength={120} value={f.title} onChange={on("title")} className={inputClass} />
        </Field>
        <Field id="spk-company" label="Company" error={crud.err("company")}>
          <input id="spk-company" maxLength={120} value={f.company} onChange={on("company")} className={inputClass} />
        </Field>
      </div>
      <Field id="spk-country" label="Country" error={crud.err("country")}>
        <input id="spk-country" maxLength={60} value={f.country} onChange={on("country")} className={inputClass} />
      </Field>
      <Field id="spk-bio" label="Short bio" error={crud.err("bio")}>
        <textarea id="spk-bio" rows={3} maxLength={2000} value={f.bio} onChange={on("bio")} className={textareaClass} />
      </Field>
      <Field id="spk-photo" label="Photo URL" error={crud.err("photoUrl")} hint="Optional square photo. Without it we show initials.">
        <input id="spk-photo" type="url" maxLength={500} value={f.photoUrl} onChange={on("photoUrl")} className={inputClass} {...crud.aria("photoUrl", "spk-photo")} />
      </Field>
      {blocked && <p className="text-[13px] text-tf-text-3">{blocked}</p>}
    </EditorDialog>
  );
}
