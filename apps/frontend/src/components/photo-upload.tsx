"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/components/i18n";
import { Camera, ShieldCheck, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const MAX_EDGE = 1600;

/** Downscale on the device: phone photos are 3–8 MB. The server re-encodes to WebP anyway. */
async function resize(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  // Browsers that cannot encode WebP (older Safari) silently return PNG, so check the type.
  const webp = await encode("image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await encode("image/jpeg");
  if (!jpeg) throw new Error("Resize failed");
  return jpeg;
}

export function PhotoUpload({ slug, sessionId, variant = "inline" }: { slug: string; sessionId?: string; variant?: "inline" | "gallery" }) {
  const { t } = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const captionId = useId();
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  // With photo control on and no sticker photo yet, the first upload asks for one (#89).
  const stickerInput = useRef<HTMLInputElement>(null);
  const [waiting, setWaiting] = useState<File | null>(null);

  async function uploadSticker(sticker: File) {
    if (!waiting) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", sticker);
      form.set("label", "NO PHOTO sticker");
      const res = await fetch(`/api/events/${slug}/photo-markers`, { method: "POST", body: form });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t("photos.uploadFailed"));
      toast.success(t("photos.stickerSaved"));
      const photo = waiting;
      setWaiting(null);
      setBusy(false);
      await upload(photo);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.uploadFailed"));
      setBusy(false);
    } finally {
      if (stickerInput.current) stickerInput.current.value = "";
    }
  }

  async function upload(file: File) {
    setBusy(true);
    try {
      const blob = await resize(file);
      const form = new FormData();
      form.set("file", new File([blob], blob.type === "image/webp" ? "photo.webp" : "photo.jpg", { type: blob.type }));
      if (caption) form.set("caption", caption);
      if (sessionId) form.set("sessionId", sessionId);
      const res = await fetch(`/api/events/${slug}/photos`, { method: "POST", body: form });
      const body = (await res.json()) as { error?: string; details?: { code?: string }; photo?: { status?: string } };
      if (res.status === 409 && body.details?.code === "sticker_required") {
        setWaiting(file);
        return;
      }
      if (!res.ok) throw new Error(body.error);
      // With additional photo control on, the photo may be held for the sticker check (#89).
      if (body.photo?.status === "flagged" || body.photo?.status === "pending_check") toast.info(t("photos.heldForReview"));
      else toast.success(t("photos.shared"));
      setCaption("");
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.uploadFailed"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; setOpen(next); if (!next) setWaiting(null); }}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-photo-upload-fab={variant === "gallery" ? "" : undefined}
        className={variant === "gallery"
          ? "tf-btn tf-btn--primary fixed right-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 min-h-14 rounded-full shadow-[var(--shadow-fab)] min-[900px]:static min-[900px]:z-auto min-[900px]:min-h-[52px] min-[900px]:rounded-[var(--radius-md)] min-[900px]:shadow-none"
          : "tf-btn tf-btn--secondary self-start"}
      >
        <Camera aria-hidden /> {t("photos.share")}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={t("photos.choose")}
        className="hidden"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
      <input
        ref={stickerInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={t("photos.chooseSticker")}
        className="hidden"
        onChange={(e) => e.target.files?.[0] && uploadSticker(e.target.files[0])}
      />
      <DialogContent className="p-6" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="pr-6 text-[22px] leading-7 font-extrabold">{t("photos.share")}</DialogTitle>
          <DialogDescription>{sessionId ? t("photos.fromSession") : t("photos.fromEvent")} {t("photos.chooseToUpload")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor={captionId} className="text-sm font-semibold">{t("photos.caption")} <span className="font-normal text-tf-text-3">{t("photos.optional")}</span></label>
          <Input id={captionId} placeholder={t("photos.captionPlaceholder")} className="min-h-11" value={caption} disabled={busy} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
        </div>
        {waiting ? (
          <div className="space-y-3 rounded-[12px] border border-[var(--warning-line)] bg-[var(--warning-bg)] p-4" role="alert">
            <p className="text-sm font-semibold text-tf-warning-text">{t("photos.stickerRequiredTitle")}</p>
            <p className="text-sm text-tf-text-2">{t("photos.stickerRequired")}</p>
            <button type="button" onClick={() => stickerInput.current?.click()} disabled={busy} className="tf-btn tf-btn--primary tf-btn--block" aria-busy={busy}>
              <ShieldCheck aria-hidden /> {busy ? t("photos.uploading") : t("photos.uploadSticker")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="tf-btn tf-btn--primary tf-btn--block" aria-busy={busy}>
            <Upload aria-hidden /> {busy ? t("photos.uploading") : t("photos.choosePhoto")}
          </button>
        )}
        <p className="text-xs leading-relaxed text-tf-text-3" role="status">{busy ? t("photos.sharing") : t("photos.hint")}</p>
      </DialogContent>
    </Dialog>
  );
}
