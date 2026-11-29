import { arePhotosExpired, type EventConfig } from "@hacktel/shared";
import { data } from "../data";
import { publish } from "./live";

/**
 * Real server clock (with optional `DEMO_NOW` server env override).
 * Destructive file deletion NEVER uses the client-supplied `ba_now` demo cookie,
 * so a browser testing future dates cannot wipe stored photo files on disk.
 */
export function serverNow(): Date {
  const override = process.env.DEMO_NOW;
  if (override) {
    const d = new Date(override);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

/**
 * Marks due photos of an event as `expired` and deletes their image files.
 * Safe to call on read, after retention edits, at startup, and on a timer.
 */
export async function expireEventPhotos(event: EventConfig, now: Date = serverNow()): Promise<number> {
  if (!arePhotosExpired(event, now)) return 0;
  const list = await data.listPhotos(event.id);
  const due = list.filter((p) => p.status !== "expired" && p.status !== "discarded");
  if (!due.length) return 0;

  const deletedAt = now.toISOString();
  for (const photo of due) {
    await data.deletePhotoFile(photo.id);
    await data.updatePhoto(photo.id, { status: "expired", fileDeletedAt: deletedAt });
  }
  publish(event.id, "photos");
  return due.length;
}

/** Sweeps all events and expires photos whose retention window has ended. */
export async function expireDuePhotos(now: Date = serverNow()): Promise<number> {
  const events = await data.listEvents();
  let total = 0;
  for (const event of events) {
    total += await expireEventPhotos(event, now);
  }
  return total;
}

/** Runs an initial sweep at startup and repeats periodically in the background. */
export function startPhotoRetentionSweep(intervalMs = 60 * 60 * 1000) {
  void expireDuePhotos().catch((e) => console.error("[photos] initial retention sweep failed", e));
  setInterval(() => {
    void expireDuePhotos().catch((e) => console.error("[photos] retention sweep failed", e));
  }, intervalMs).unref?.();
}
