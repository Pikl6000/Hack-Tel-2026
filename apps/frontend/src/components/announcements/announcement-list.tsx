"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pin, PinOff, Pencil, Trash2 } from "lucide-react";
import type { Announcement } from "@hacktel/shared";
import { formatTime } from "@hacktel/shared";
import { EditorDialog, sendJson } from "@/components/admin/editor-dialog";
import { AnnouncementFields, AnnouncementStatusBadge, draftFromAnnouncement, toPayload, type AnnouncementDraft } from "./announcement-fields";
import { cn } from "@/lib/utils";

/** Organizer's announcement list: edit, pin/unpin and delete, drafts and scheduled ones included. */
export function AnnouncementList({
  slug,
  announcements,
  timezone,
  now,
}: {
  slug: string;
  announcements: Announcement[];
  timezone: string;
  now: Date;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [draft, setDraft] = useState<AnnouncementDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  function openEdit(a: Announcement) {
    setEditing(a);
    setDraft(draftFromAnnouncement(a, timezone, now));
    setErrors({});
  }

  async function save() {
    if (!editing || !draft) return;
    const result = toPayload(draft, timezone);
    if (!result.ok) return setErrors(result.errors);
    // publishAt only matters for scheduled; clear it when switching back to live.
    setBusy(true);
    const res = await sendJson(`/api/events/${slug}/announcements/${editing.id}`, "PUT", result.payload);
    setBusy(false);
    if (!res.ok) return setErrors(res.errors);
    toast.success("Announcement saved");
    setEditing(null);
    router.refresh();
  }

  async function togglePin(a: Announcement) {
    if (pinningId) return;
    setPinningId(a.id);
    try {
      const res = await sendJson(`/api/events/${slug}/announcements/${a.id}`, "PUT", { pinned: !a.pinned });
      if (!res.ok) return;
      toast.success(a.pinned ? "Unpinned" : "Pinned to the top");
      router.refresh();
    } finally {
      setPinningId(null);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    const res = await sendJson(`/api/events/${slug}/announcements/${id}`, "DELETE");
    setBusy(false);
    if (!res.ok) return;
    toast.success("Announcement deleted");
    setPendingDelete(null);
    setEditing(null);
    router.refresh();
  }

  if (announcements.length === 0) {
    return <p className="text-[13px] text-tf-text-3">Nothing yet. Published, scheduled and draft announcements land here.</p>;
  }

  return (
    <>
      <ul className="flex flex-col gap-2">
        {announcements.map((a) => (
          <li
            key={a.id}
            className={cn(
              "flex flex-col gap-1.5 rounded-[12px] border px-3 py-2.5 text-[13px] leading-[18px]",
              a.level === "warning" ? "border-tf-warning-line bg-tf-warning-bg text-tf-warning-text" : "border-tf-line bg-tf-surface-2 text-tf-text-2",
              a.pinned && "ring-1 ring-tf-accent-subtle-line",
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <AnnouncementStatusBadge a={a} tz={timezone} now={now} />
              {a.pinned && (
                <span className="tf-badge tf-badge--mine tf-badge--pill">
                  <Pin className="size-3" aria-hidden /> Pinned
                </span>
              )}
              <span className="font-bold tabular-nums">{formatTime(a.createdAt, timezone)}</span>
            </div>
            <p>{a.message}</p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="tf-btn tf-btn--ghost min-h-9 px-2.5 text-[12px]"
                disabled={busy || pinningId === a.id}
                onClick={() => togglePin(a)}
              >
                {a.pinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
                {a.pinned ? "Unpin" : "Pin"}
              </button>
              <button type="button" className="tf-btn tf-btn--ghost min-h-9 px-2.5 text-[12px]" onClick={() => openEdit(a)}>
                <Pencil className="size-3.5" aria-hidden /> Edit
              </button>
              {pendingDelete === a.id ? (
                <>
                  <button type="button" className="tf-btn tf-btn--primary min-h-9 px-2.5 text-[12px]" disabled={busy} onClick={() => remove(a.id)}>
                    <Trash2 className="size-3.5" aria-hidden /> {busy ? "Deleting…" : "Yes, delete"}
                  </button>
                  <button type="button" className="tf-btn tf-btn--ghost min-h-9 px-2.5 text-[12px]" disabled={busy} onClick={() => setPendingDelete(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="tf-btn tf-btn--ghost min-h-9 px-2.5 text-[12px]" onClick={() => setPendingDelete(a.id)}>
                  <Trash2 className="size-3.5" aria-hidden /> Delete
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {editing && draft && (
        <EditorDialog open onOpenChange={(open) => !open && setEditing(null)} title="Edit announcement" busy={busy} onSubmit={save}>
          <AnnouncementFields value={draft} onChange={setDraft} tz={timezone} errors={errors} idPrefix="edit-ann" />
        </EditorDialog>
      )}
    </>
  );
}
