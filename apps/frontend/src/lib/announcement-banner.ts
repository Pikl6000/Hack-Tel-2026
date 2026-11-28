/** The fields the banner needs; an `Announcement` from @hacktel/shared fits. No runtime imports, so unit tests run it directly. */
type BannerCandidate = {
  level: "info" | "warning";
  createdAt: string;
  publishAt?: string;
  pinned?: boolean;
};

/** When the attendee could first see it: scheduled posts count from their publish time. */
const shownAt = (a: BannerCandidate) => Date.parse(a.publishAt ?? a.createdAt);

/**
 * Which announcement goes into the amber strip under the top bar, or undefined for none.
 * The feed puts pinned posts first, so its first item is not "the latest" any more:
 * - a pinned Important always stays in the strip (newest of them),
 * - otherwise the newest post by time, shown only when it is Important (as before pinning existed).
 */
export function bannerAnnouncement<T extends BannerCandidate>(feed: readonly T[]): T | undefined {
  const byTime = [...feed].sort((a, b) => shownAt(b) - shownAt(a));
  const pinnedImportant = byTime.find((a) => a.pinned && a.level === "warning");
  if (pinnedImportant) return pinnedImportant;
  const newest = byTime[0];
  return newest?.level === "warning" ? newest : undefined;
}
