"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Video } from "lucide-react";
import { cn } from "@/lib/utils";

/** Organizer composer: type (Info / Important) as two pressable tiles, message, Teams hint, one primary action. */
export function AnnouncementForm({ slug, eventName }: { slug: string; eventName?: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState<"info" | "warning">("info");
  const [busy, setBusy] = useState(false);

  const tile = (on: boolean, important: boolean) =>
    cn(
      "flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-[12px] border-[1.5px] px-3.5 py-2.5 text-left",
      important ? "bg-tf-warning-bg text-tf-warning-text" : "bg-tf-surface text-tf-text",
      on ? (important ? "border-tf-warning-icon" : "border-tf-text") : important ? "border-tf-warning-line" : "border-tf-line-strong",
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await fetch(`/api/events/${slug}/announcements`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, level }),
        });
        setBusy(false);
        if (!res.ok) return toast.error((await res.json()).error ?? "Could not publish the announcement");
        toast.success("Announcement published");
        setMessage("");
        router.refresh();
      }}
    >
      <fieldset className="grid grid-cols-2 gap-2.5">
        <legend className="mb-2 text-sm font-bold">Type</legend>
        <button type="button" aria-pressed={level === "info"} onClick={() => setLevel("info")} className={tile(level === "info", false)}>
          <strong className="text-[15px]">Info</strong>
          <span className="text-[13px] text-tf-text-2">Shown in the feed</span>
        </button>
        <button type="button" aria-pressed={level === "warning"} onClick={() => setLevel("warning")} className={tile(level === "warning", true)}>
          <strong className="text-[15px]">Important</strong>
          <span className="text-[13px]">Amber banner for everyone</span>
        </button>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor="ann-body" className="text-sm font-bold">
          Message
        </label>
        <textarea
          id="ann-body"
          required
          maxLength={500}
          rows={3}
          placeholder="‘Zero trust in practice’ has moved to Room Beta, 1st floor."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="resize-y rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface px-3.5 py-3 text-[15px] leading-[22px] text-tf-text placeholder:text-tf-text-3 focus-visible:border-tf-text"
        />
        <span className="self-end text-xs text-tf-text-3 tabular-nums">{message.length}/500</span>
      </div>

      <p className="flex items-start gap-2.5 rounded-[12px] bg-tf-teams-bg px-3.5 py-3 text-[13px] leading-[18px] text-tf-teams-text">
        <Video className="mt-px size-4 shrink-0" aria-hidden />
        <span>
          With Microsoft 365 connected, this also posts to the <strong>{eventName ?? "event"}</strong> channel in Teams.
        </span>
      </p>

      <button type="submit" className="tf-btn tf-btn--primary tf-btn--block min-h-12" disabled={busy}>
        <Send aria-hidden /> {busy ? "Publishing…" : "Publish announcement"}
      </button>
    </form>
  );
}
