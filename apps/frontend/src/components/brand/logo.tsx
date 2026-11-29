import { cn } from "@/lib/utils";

/** Platform name. Event names stay event data; this is only the product brand. */
export const BRAND_NAME = "Eventy";
/** Name of the attendee AI assistant. */
export const ASSISTANT_NAME = "Evie";

const E_PATH = "M170 160V352M170 160H330M170 256H282M170 352H330";
// Four-point spark centred where the Eventy "live" dot sits.
const SPARK_PATH = "M356 208Q356 256 404 256Q356 256 356 304Q356 256 308 256Q356 256 356 208Z";

/**
 * Eventy mark: an "E" drawn as agenda rows with a "live now" dot on the middle row.
 * The `evie` variant swaps the dot for an AI spark, so the assistant reads as part of the app.
 */
export function BrandMark({ variant = "eventy", className }: { variant?: "eventy" | "evie"; className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={cn("shrink-0", className)}>
      <rect width="512" height="512" rx="112" fill="var(--accent)" />
      <path d={E_PATH} fill="none" stroke="#fff" strokeWidth="52" strokeLinecap="round" strokeLinejoin="round" />
      {variant === "evie" ? (
        <path d={SPARK_PATH} fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" />
      ) : (
        <circle cx="356" cy="256" r="26" fill="#fff" />
      )}
    </svg>
  );
}

/** Mark + wordmark lockup for the landing and admin pages. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark className="size-9" />
      <span className="text-[22px] leading-none font-extrabold tracking-[-0.02em]">{BRAND_NAME}</span>
    </span>
  );
}
