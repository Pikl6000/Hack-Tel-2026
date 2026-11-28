"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const MAX_EDGE = 1600;

/** Downscale on the device: phone photos are 3–8 MB, Graph simple upload is ≤ 4 MB. */
async function resize(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Resize failed"))), "image/jpeg", 0.85),
  );
}

export function PhotoUpload({ slug, sessionId, variant = "inline" }: { slug: string; sessionId?: string; variant?: "inline" | "gallery" }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const captionId = useId();
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      const blob = await resize(file);
      const form = new FormData();
      form.set("file", new File([blob], "photo.jpg", { type: "image/jpeg" }));
      if (caption) form.set("caption", caption);
      if (sessionId) form.set("sessionId", sessionId);
      const res = await fetch(`/api/events/${slug}/photos`, { method: "POST", body: form });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Photo shared");
      setCaption("");
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={variant === "gallery"
          ? "tf-btn tf-btn--primary fixed right-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 min-h-14 rounded-full shadow-[var(--shadow-fab)] min-[900px]:static min-[900px]:z-auto min-[900px]:min-h-[52px] min-[900px]:rounded-[var(--radius-md)] min-[900px]:shadow-none"
          : "tf-btn tf-btn--secondary self-start"}
      >
        <Camera aria-hidden /> Share a photo
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Choose a photo to share"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
      <DialogContent className="p-6" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="pr-6 text-[22px] leading-7 font-extrabold">Share a photo</DialogTitle>
          <DialogDescription>{sessionId ? "Add a moment from this session." : "Add a moment from the event."} Choose a photo to upload it.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor={captionId} className="text-sm font-semibold">Caption <span className="font-normal text-tf-text-3">(optional)</span></label>
          <Input id={captionId} placeholder="What’s happening?" className="min-h-11" value={caption} disabled={busy} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
        </div>
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="tf-btn tf-btn--primary tf-btn--block" aria-busy={busy}>
          <Upload aria-hidden /> {busy ? "Uploading…" : "Choose a photo"}
        </button>
        <p className="text-xs leading-relaxed text-tf-text-3" role="status">{busy ? "Sharing your photo. This may take a moment." : "Photos are resized before upload. Use a format your browser can open, such as JPG or PNG."}</p>
      </DialogContent>
    </Dialog>
  );
}
