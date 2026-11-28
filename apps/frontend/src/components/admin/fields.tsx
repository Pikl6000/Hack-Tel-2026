import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Text input / select styling shared by the admin forms (same look as the sign-in form). */
export const inputClass =
  "h-12 w-full rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface px-3.5 text-[15px] font-medium text-tf-text placeholder:font-normal placeholder:text-tf-text-3 focus-visible:border-tf-text aria-[invalid=true]:border-tf-warning-icon";

export const textareaClass =
  "resize-y rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface px-3.5 py-3 text-[15px] leading-[22px] text-tf-text placeholder:text-tf-text-3 focus-visible:border-tf-text";

/** Label + control + optional hint / error, wired up for screen readers via ids. */
export function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} className="text-[13px] font-semibold text-tf-warning-text" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="text-[13px] text-tf-text-3">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

type ApiIssue = { path?: (string | number)[]; message: string };

/** Turns a backend 422 body ({ details: zod issues }) into { "venue.name": "message" }. */
export function fieldErrors(body: { details?: unknown }): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(body.details)) {
    for (const issue of body.details as ApiIssue[]) {
      const key = (issue.path ?? []).join(".");
      if (key && !out[key]) out[key] = issue.message;
    }
  } else if (body.details && typeof body.details === "object" && "field" in body.details) {
    out[String((body.details as { field: unknown }).field)] = "";
  }
  return out;
}
