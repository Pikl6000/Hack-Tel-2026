import { z } from "zod";
import type { PhotoImport, PhotoMarker } from "./schemas";
import type { PhotoDto } from "./types";

/**
 * "NO PHOTO" sticker check (#89, docs/PHOTO_CHECK.md).
 * The organizer turns on "additional photo control" for the event and uploads a
 * reference photo of the sticker once; every imported or uploaded photo is then
 * checked by a vision model before it is published.
 */

/** A reference image of the sticker (`PhotoMarker` in schemas.ts, docs/DATABASE.md §3.14a) with its image URL. */
export type PhotoMarkerDto = PhotoMarker & { url: string };

export const PhotoCheckSettingsInput = z.object({ enabled: z.boolean() });
export const PhotoMarkerUpdateInput = z
  .object({ active: z.boolean().optional(), label: z.string().trim().min(1).max(100).optional() })
  .refine((v) => v.active !== undefined || v.label !== undefined, { message: "Nothing to update" });

/** `sourceUrl`: a shared Google Drive folder link, or `local:<folder>` for demo photos on the server. */
export const PhotoImportInput = z.object({
  sourceUrl: z.string().trim().min(3).max(500).optional(),
  /** Optional target session album; omitted = whole-event album. */
  sessionId: z.string().trim().min(1).max(80).optional(),
});

export const PhotoReviewInput = z.object({ decision: z.enum(["keep", "delete"]) });

/** What the vision model must return for one photo. */
export const PhotoCheckResultSchema = z.object({
  /** Probability 0..1 that a reference sticker is visible on anyone in the photo. */
  probability: z.number().min(0).max(1),
  /** 1-based index of the reference image that matches best, 0 = none. */
  markerIndex: z.number().int().min(0).max(10),
  /** One short sentence, for the organizer's review queue. */
  reason: z.string().max(400),
});
export type PhotoCheckResult = z.infer<typeof PhotoCheckResultSchema>;

/** GET/PUT /api/events/:slug/photo-check */
export type PhotoCheckSettingsResponse = { enabled: boolean; markers: PhotoMarkerDto[] };

/** PUT /api/events/:slug/photo-retention (#126) */
export const PhotoRetentionInput = z.object({
  photoRetentionDays: z.number().int().min(0, "Must be 0 or more days").max(3650, "At most 3650 days"),
});
export type PhotoRetentionResponse = { photoRetentionDays: number; availableUntil: string };

/** GET /api/events/:slug/photos/review: photos waiting for a human decision. */
export type PhotoReviewResponse = { photos: (PhotoDto & { markerLabel?: string })[] };

/** Progress of a background sticker check run (POST/GET /api/events/:slug/photo-checks). */
export type PhotoCheckRun = {
  running: boolean;
  total: number;
  checked: number;
  published: number;
  flagged: number;
  /** Still `pending_check` because the AI failed or no active sticker exists. */
  failed: number;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
};

export type PhotoImportResponse = { import: PhotoImport };
