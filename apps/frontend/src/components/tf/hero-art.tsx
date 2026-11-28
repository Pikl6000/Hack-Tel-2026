import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Wireframe globe motif for dark heroes. Bleeds off the top-right edge, never
 * animated, aria-hidden. Colours follow --accent / --accent-text, so wrapping it
 * in `data-track="…"` + `style={{ "--accent": "var(--track)" }}` re-tints it.
 */
export function HeroArt({ size = 380, className, style }: { size?: number; className?: string; style?: React.CSSProperties }) {
  // Unique per instance: Home/Sign in render two HeroArts (phone + desktop) and one is display:none.
  const id = `tfg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 380 380"
      className={cn("pointer-events-none absolute", className)}
      style={{ right: -size * 0.4, top: -size * 0.1, opacity: "var(--heroart-opacity, 0.9)", ...style }}
    >
      <defs>
        <radialGradient id={`${id}-g`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}-b`}>
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <circle cx="190" cy="190" r="185" fill={`url(#${id}-g)`} />
      <g fill="none" stroke="var(--accent)" strokeOpacity="0.5" strokeWidth="1">
        <circle cx="190" cy="190" r="150" />
        <ellipse cx="190" cy="190" rx="150" ry="52" />
        <ellipse cx="190" cy="190" rx="150" ry="104" />
        <ellipse cx="190" cy="190" rx="52" ry="150" />
        <ellipse cx="190" cy="190" rx="104" ry="150" />
        <line x1="40" y1="190" x2="340" y2="190" />
      </g>
      <g fill="none" stroke="var(--accent-text)" strokeOpacity="0.8" strokeWidth="1.2">
        <path d="M86 112 Q150 60 236 92 T318 170" />
        <path d="M70 230 Q140 300 230 262 T300 120" />
      </g>
      <g fill="var(--accent-text)" filter={`url(#${id}-b)`}>
        <circle cx="86" cy="112" r="5" />
        <circle cx="236" cy="92" r="5" />
        <circle cx="318" cy="170" r="5" />
        <circle cx="230" cy="262" r="5" />
        <circle cx="70" cy="230" r="5" />
      </g>
      <g fill="var(--on-accent)">
        <circle cx="86" cy="112" r="2.5" />
        <circle cx="236" cy="92" r="2.5" />
        <circle cx="318" cy="170" r="2.5" />
        <circle cx="230" cy="262" r="2.5" />
        <circle cx="70" cy="230" r="2.5" />
        <circle cx="300" cy="120" r="2" />
      </g>
    </svg>
  );
}
