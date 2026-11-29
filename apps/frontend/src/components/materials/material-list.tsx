"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileText, Loader2, Presentation, Trash2, Upload } from "lucide-react";
import type { MaterialDto } from "@hacktel/shared";
import { useT } from "@/components/i18n";
import { inputClass } from "@/components/admin/fields";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const isPptx = (contentType: string) => contentType === PPTX;

/**
 * Presentations as files (#125, O-24 / P-26): attendees download what the organizer uploaded,
 * organizers additionally upload a PDF/PPTX and delete one with a two-click confirm.
 */
export function MaterialList({
  materials,
  isOrganizer = false,
  showSession = false,
  sessionTitles,
  emptyText,
}: {
  materials: MaterialDto[];
  isOrganizer?: boolean;
  /** Admin overview: shows which session each file belongs to. */
  showSession?: boolean;
  sessionTitles?: Record<string, string>;
  emptyText?: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);

  async function remove(id: string) {
    setDeleting(id);
    try {
      const res = await fetch(`/api/materials/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || t("materials.deleteFailed"));
      }
      toast.success(t("materials.deleted"));
      setArmed(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("materials.deleteFailed"));
    } finally {
      setDeleting(null);
    }
  }

  if (!materials.length) return <p className="text-sm text-tf-text-3">{emptyText ?? t("materials.empty")}</p>;

  return (
    <ul className="grid gap-3">
      {materials.map((m) => (
        <li key={m.id} className="tf-card grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-3 p-4 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:items-center">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-tf-accent-subtle text-tf-accent-text"
            aria-hidden
          >
            {isPptx(m.contentType) ? <Presentation className="size-5" /> : <FileText className="size-5" />}
          </span>
          <span className="min-w-0 break-words">
            <span className="block font-bold break-words text-tf-text">{m.title}</span>
            {m.description && (
              <span className="mt-0.5 block text-sm leading-relaxed text-tf-text-2">{m.description}</span>
            )}
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tf-text-3">
              <span>{isPptx(m.contentType) ? t("materials.pptx") : t("materials.pdf")}</span>
              <span aria-hidden>·</span>
              <span className="tabular-nums">{formatBytes(m.sizeBytes)}</span>
              {showSession && (
                <>
                  <span aria-hidden>·</span>
                  <span>{m.sessionId ? (sessionTitles?.[m.sessionId] ?? t("materials.forSession")) : t("materials.eventLevelShort")}</span>
                </>
              )}
            </span>
          </span>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 sm:col-span-1">
            <a
              href={m.url}
              download={m.fileName}
              className="tf-btn tf-btn--secondary min-h-11"
              aria-label={t("materials.downloadAria", { title: m.title })}
            >
              <Download aria-hidden /> {t("materials.download")}
            </a>
            {isOrganizer &&
              (armed === m.id ? (
                <button
                  type="button"
                  disabled={deleting === m.id}
                  onClick={() => remove(m.id)}
                  aria-label={t("materials.confirmDelete")}
                  className="tf-btn border-tf-warning-line bg-tf-warning-bg px-3 text-tf-warning-text"
                  aria-busy={deleting === m.id}
                >
                  <Trash2 aria-hidden /> {deleting === m.id ? t("materials.deleting") : t("materials.deleteQ")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setArmed(m.id)}
                  aria-label={t("materials.deleteAria", { title: m.title })}
                  className="tf-iconbtn bg-tf-surface"
                >
                  <Trash2 className="size-[18px]" aria-hidden />
                </button>
              ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Organizer upload dialog. From a session page the session is fixed (`sessionId`); on the
 * event-wide admin page the organizer picks one, or leaves it empty for an event-level file.
 */
export function MaterialUpload({
  slug,
  sessionId,
  sessions,
  label,
}: {
  slug: string;
  sessionId?: string;
  sessions?: { id: string; title: string }[];
  label?: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const sessionSelectId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pickedSession, setPickedSession] = useState(sessionId ?? "");
  const [fileName, setFileName] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      if (title.trim()) form.set("title", title.trim());
      if (description.trim()) form.set("description", description.trim());
      const targetSession = sessionId ?? pickedSession;
      if (targetSession) form.set("sessionId", targetSession);
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/materials`, { method: "POST", body: form });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || t("materials.uploadFailed"));
      }
      toast.success(t("materials.uploaded"));
      setTitle("");
      setDescription("");
      setFileName(null);
      if (input.current) input.current.value = "";
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("materials.uploadFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) setFileName(null);
      }}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="tf-btn tf-btn--secondary self-start"
      >
        <Upload aria-hidden /> {label ?? t("materials.upload")}
      </button>
      <DialogContent className="p-6" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="pr-6 text-[22px] leading-7 font-extrabold">{t("materials.upload")}</DialogTitle>
          <DialogDescription>{t("materials.uploadText")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label htmlFor={titleId} className="text-sm font-semibold">
            {t("materials.title")} <span className="font-normal text-tf-text-3">{t("materials.optional")}</span>
          </label>
          <Input
            id={titleId}
            className="min-h-11"
            placeholder={t("materials.titlePlaceholder")}
            value={title}
            disabled={busy}
            maxLength={150}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <label htmlFor={descriptionId} className="text-sm font-semibold">
            {t("materials.description")} <span className="font-normal text-tf-text-3">{t("materials.optional")}</span>
          </label>
          <Input
            id={descriptionId}
            className="min-h-11"
            placeholder={t("materials.descriptionPlaceholder")}
            value={description}
            disabled={busy}
            maxLength={500}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {!sessionId && sessions && sessions.length > 0 && (
          <div className="space-y-2">
            <label htmlFor={sessionSelectId} className="text-sm font-semibold">
              {t("materials.session")}
            </label>
            <select
              id={sessionSelectId}
              className={inputClass}
              value={pickedSession}
              disabled={busy}
              onChange={(e) => setPickedSession(e.target.value)}
            >
              <option value="">{t("materials.eventLevel")}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx"
          aria-label={t("materials.choose")}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setFileName(file.name);
            if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
          }}
        />

        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className={cn(
            "tf-btn tf-btn--secondary tf-btn--block min-h-11 justify-start",
            fileName && "font-semibold",
          )}
        >
          <FileText aria-hidden className="shrink-0" />
          <span className="truncate">{fileName ?? t("materials.choose")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const file = input.current?.files?.[0];
            if (!file) {
              toast.error(t("materials.choose"));
              return;
            }
            void upload(file);
          }}
          disabled={busy || !fileName}
          className="tf-btn tf-btn--primary tf-btn--block"
          aria-busy={busy}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
          {busy ? t("materials.uploading") : t("materials.uploadSubmit")}
        </button>
        <p className="text-xs leading-relaxed text-tf-text-3" role="status">
          {busy ? t("materials.uploadingHint") : t("materials.hint")}
        </p>
      </DialogContent>
    </Dialog>
  );
}
