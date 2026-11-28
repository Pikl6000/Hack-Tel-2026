"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Organizer-only: removes a photo from the gallery.
 * Two-click confirm instead of window.confirm(), which is blocked in
 * cross-origin iframes (e.g. a Teams tab).
 */
export function DeletePhotoButton({ photoId, className }: { photoId: string; className?: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(photoId)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Delete failed");
      }
      toast.success("Photo deleted");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  if (armed) {
    return (
      <Button variant="destructive" size="sm" disabled={busy} onClick={remove} className={className}>
        <Trash2 /> {busy ? "Deleting…" : "Delete?"}
      </Button>
    );
  }

  return (
    <Button variant="secondary" size="icon-sm" aria-label="Delete photo" onClick={() => setArmed(true)} className={className}>
      <Trash2 />
    </Button>
  );
}
