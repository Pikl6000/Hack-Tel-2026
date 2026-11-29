"use client";

import { useEffect } from "react";
import { releaseEarlyClicks } from "@/lib/early-clicks";

/** Replays a tap made before hydration (see lib/early-clicks.ts). Rendered once in the root layout. */
export function EarlyClicks() {
  useEffect(() => {
    // A task of its own, outside React's commit: the replayed input/click events must be handled
    // (and their state updates flushed) like real user events, one after another.
    const id = setTimeout(releaseEarlyClicks, 0);
    return () => clearTimeout(id);
  }, []);
  return null;
}
