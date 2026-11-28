"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Organizer-only: removes a photo from the gallery. */
export function DeletePhotoButton({ photoId, className }: { photoId: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm("Delete this photo?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/photos/${photoId}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Photo deleted");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" size="icon-sm" aria-label="Delete photo" disabled={busy} onClick={remove} className={className}>
      <Trash2 />
    </Button>
  );
}
