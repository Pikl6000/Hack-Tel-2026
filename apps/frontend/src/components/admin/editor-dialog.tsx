"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Save, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fieldErrors } from "./fields";

export type SendResult = { ok: true; body: unknown } | { ok: false; errors: Record<string, string> };

/**
 * JSON request to the same-origin API. On failure shows the backend message as
 * a toast and returns per-field errors (422 validation, 409 schedule conflict).
 */
export async function sendJson(url: string, method: "POST" | "PUT" | "DELETE", payload?: unknown): Promise<SendResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({ error: res.statusText }));
    if (res.ok) return { ok: true, body };
    toast.error(res.status === 422 ? "Check the highlighted fields" : (body.error ?? "Something went wrong"));
    return { ok: false, errors: fieldErrors(body) };
  } catch {
    toast.error("Could not reach the server");
    return { ok: false, errors: {} };
  }
}

/**
 * Modal form used by every program-editor entity: title, fields, save, and an
 * optional two-step delete (first click asks, second click deletes).
 */
export function EditorDialog({
  open,
  onOpenChange,
  title,
  description,
  busy,
  saveLabel = "Save",
  saveDisabled,
  onSubmit,
  onDelete,
  deleteWarning,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  busy: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
  onSubmit: () => void;
  onDelete?: () => void;
  deleteWarning?: string;
  children: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const change = (next: boolean) => {
    if (busy) return;
    setConfirming(false);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto p-5 sm:max-w-[600px] min-[640px]:p-6" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="pr-8 text-[22px] leading-7 font-extrabold">{title}</DialogTitle>
          {description && <DialogDescription className="text-[14px] text-tf-text-2">{description}</DialogDescription>}
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}

          {confirming && onDelete ? (
            <div className="tf-conflict flex-col gap-3" role="alert">
              <span className="font-semibold">{deleteWarning ?? "Delete this for good?"}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="tf-btn tf-btn--primary" disabled={busy} onClick={onDelete}>
                  <Trash2 aria-hidden /> {busy ? "Deleting…" : "Yes, delete"}
                </button>
                <button type="button" className="tf-btn tf-btn--ghost" disabled={busy} onClick={() => setConfirming(false)}>
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col-reverse gap-2 min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between">
              {onDelete ? (
                <button type="button" className="tf-btn tf-btn--ghost" disabled={busy} onClick={() => setConfirming(true)}>
                  <Trash2 aria-hidden /> Delete
                </button>
              ) : (
                <span />
              )}
              <button type="submit" className="tf-btn tf-btn--primary" disabled={busy || saveDisabled}>
                <Save aria-hidden /> {busy ? "Saving…" : saveLabel}
              </button>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
