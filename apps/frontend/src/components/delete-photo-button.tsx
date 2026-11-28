"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/components/i18n";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Organizer-only: removes a photo from the gallery.
 * Two-click confirm instead of window.confirm(), which is blocked in
 * cross-origin iframes (e.g. a Teams tab).
 */
export function DeletePhotoButton({ photoId, className }: { photoId: string; className?: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { t } = useT();

  useEffect(() => {
    if (!armed || busy) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed, busy]);

  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(photoId)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || t("photos.deleteFailed"));
      }
      toast.success(t("photos.deleted"));
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.deleteFailed"));
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  if (armed) {
    return (
      <button type="button" disabled={busy} onClick={remove} aria-label={t("photos.confirmDelete")} className={cn("tf-btn border-tf-warning-line bg-tf-warning-bg px-3 text-tf-warning-text", className)}>
        <Trash2 aria-hidden /> {busy ? t("photos.deleting") : t("photos.deleteQ")}
      </button>
    );
  }

  return (
    <button type="button" aria-label={t("photos.delete")} onClick={() => setArmed(true)} className={cn("tf-iconbtn bg-tf-surface", className)}>
      <Trash2 className="size-[18px]" aria-hidden />
    </button>
  );
}
