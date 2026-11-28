"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function AnnouncementForm({ slug }: { slug: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState<"info" | "warning">("info");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await fetch(`/api/events/${slug}/announcements`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, level }),
        });
        setBusy(false);
        if (!res.ok) return toast.error((await res.json()).error ?? "Failed");
        toast.success("Announcement published");
        setMessage("");
        router.refresh();
      }}
    >
      <Textarea required maxLength={500} placeholder="e.g. Room Beta moved to floor 2" value={message} onChange={(e) => setMessage(e.target.value)} />
      <div className="flex items-center gap-3 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="radio" name="level" checked={level === "info"} onChange={() => setLevel("info")} /> Info
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="level" checked={level === "warning"} onChange={() => setLevel("warning")} /> Important
        </label>
        <Button type="submit" className="ml-auto" disabled={busy}>
          Publish
        </Button>
      </div>
    </form>
  );
}
