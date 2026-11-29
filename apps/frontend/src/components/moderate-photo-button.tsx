"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { useT } from "@/components/i18n";
import { cn } from "@/lib/utils";

/**
 * Organizer-only moderation button (#29): hides a published photo from attendees
 * or approves/restores a hidden photo back into the public gallery.
 */
export function ModeratePhotoButton({
  photoId,
  hidden,
  className,
}: {
  photoId: string;
  hidden: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { t } = useT();

  async function toggle() {
    setBusy(true);
    const action = hidden ? "approve" : "hide";
    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(photoId)}/moderation`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || t("photos.moderateFailed"));
      }
      toast.success(hidden ? t("photos.approvedToast") : t("photos.hiddenToast"));
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.moderateFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      aria-label={hidden ? t("photos.approve") : t("photos.hide")}
      title={hidden ? t("photos.approve") : t("photos.hide")}
      onClick={() => void toggle()}
      className={cn(
        hidden
          ? "tf-iconbtn border-tf-success-line bg-tf-success-bg text-tf-success-text"
          : "tf-iconbtn bg-tf-surface",
        className,
      )}
    >
      {hidden ? <Eye className="size-[18px]" aria-hidden /> : <EyeOff className="size-[18px]" aria-hidden />}
    </button>
  );
}
