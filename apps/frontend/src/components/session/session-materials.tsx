"use client";

import { ArrowUpRight, FileText } from "lucide-react";
import { useT } from "@/components/i18n";
import { cn } from "@/lib/utils";

const isPdf = (url: string) => /\.pdf($|[?#])/i.test(url);
/** Same rule as the admin input (`HTTP_URL_OR_PATH` in shared/schemas.ts); also guards data stored before that validation. */
const isSafe = (url: string) => /^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i.test(url);

/**
 * Link to the speaker's slides (`Session.slidesUrl`), the "event materials" part of the session page.
 * Renders nothing when the event has no slides for this session.
 */
export function SlidesCard({ url }: { url?: string }) {
  const { t } = useT();
  if (!url || !isSafe(url)) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="tf-card flex min-h-16 items-center gap-3.5 p-4 transition-colors hover:border-tf-line-strong"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-tf-accent-subtle text-tf-accent-text" aria-hidden>
        <FileText className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-tf-text">{t("slides.label")}</span>
        <span className="block text-sm text-tf-text-3">{isPdf(url) ? t("slides.pdf") : t("slides.web")}</span>
      </span>
      <ArrowUpRight className="size-5 shrink-0 text-tf-text-3" aria-hidden />
    </a>
  );
}

/** Compact "Slides" button for the session side panel. */
export function SlidesButton({ url, className }: { url?: string; className?: string }) {
  const { t } = useT();
  if (!url || !isSafe(url)) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn("tf-btn tf-btn--secondary", className)}>
      <FileText aria-hidden /> {t("slides.label")}
    </a>
  );
}
