import type { Attendee, EventConfig, Photo, PhotoImport } from "@hacktel/shared";
import { data } from "../data";
import { runChecks } from "../ai/photo-check";
import { HttpError } from "./http";
import { publish } from "./live";
import { WEBP, toWebpPhoto } from "./images";
import { IMPORT_TYPES, MAX_IMPORT_BYTES, openPhotoSource } from "./photo-sources";

/**
 * Photo import from a shared folder (#89, docs/PHOTO_CHECK.md).
 *
 * The folder is opened and listed right away, so a bad link fails with a clear
 * error; downloading (and the sticker check, when the event's photo control is
 * on) then runs in the background and updates the import's counters.
 * Files already imported into the event (same externalId) are skipped, and so are
 * files that are not JPEG / PNG / WebP (or not a readable image) and files over
 * 10 MB; the import counts each reason so the organizer sees why (#151).
 */
const running = new Set<string>();

export async function startImport(
  event: EventConfig,
  organizer: Pick<Attendee, "id" | "name">,
  sourceUrl: string,
  now: Date,
  sessionId?: string,
): Promise<PhotoImport> {
  if (running.has(event.id)) throw new HttpError(409, "An import is already running for this event");
  running.add(event.id);
  try {
    const source = await openPhotoSource(sourceUrl);
    const files = await source.list();
    const imp = await data.createPhotoImport({
      eventId: event.id,
      provider: source.provider,
      sourceUrl,
      status: "running",
      photosFound: files.length,
      photosImported: 0,
      photosFlagged: 0,
      photosChecked: 0,
      photosSkippedExisting: 0,
      photosSkippedUnsupported: 0,
      photosSkippedTooLarge: 0,
      startedBy: organizer.id,
      startedAt: new Date().toISOString(),
    });
    // Skipped files per reason, counted in memory and written together with the next progress
    // update (after a download, an imported photo, the end or a failure), not once per file.
    const skipped = { photosSkippedExisting: 0, photosSkippedUnsupported: 0, photosSkippedTooLarge: 0 };
    void (async () => {
      try {
        // Already in the event: imported before (externalId), or a seeded photo from the same
        // local folder (storageKey photos/<folder>/<file> = externalId local:<folder>/<file>).
        const known = new Set(
          (await data.listPhotos(event.id)).flatMap((p) => [p.externalId, p.storageKey?.replace(/^photos\//, "local:")]).filter(Boolean),
        );
        const check = Boolean(event.photoCheckEnabled);
        const imported: Photo[] = [];
        for (const file of files) {
          // Skips without a download cost nothing, so they wait for the next write.
          if (known.has(file.externalId)) {
            skipped.photosSkippedExisting++;
            continue;
          }
          if (!IMPORT_TYPES.includes(file.contentType)) {
            skipped.photosSkippedUnsupported++;
            continue;
          }
          if (file.size > MAX_IMPORT_BYTES) {
            skipped.photosSkippedTooLarge++;
            continue;
          }
          const bytes = await source.download(file);
          if (bytes.length > MAX_IMPORT_BYTES) {
            skipped.photosSkippedTooLarge++;
            await data.updatePhotoImport(imp.id, { ...skipped });
            continue;
          }
          // Stored as WebP like uploads (lib/images.ts); files that are not real images are skipped.
          const image = await toWebpPhoto(bytes).catch(() => null);
          if (!image) {
            skipped.photosSkippedUnsupported++;
            await data.updatePhotoImport(imp.id, { ...skipped });
            continue;
          }
          imported.push(
            await data.addPhoto({
              eventId: event.id,
              ...(sessionId && { sessionId }),
              uploader: organizer,
              contentType: WEBP,
              data: image,
              createdAt: now.toISOString(),
              // Never visible before the check when the event's photo control is on.
              status: check ? "pending_check" : "published",
              source: source.provider,
              importId: imp.id,
              externalId: file.externalId,
            }),
          );
          await data.updatePhotoImport(imp.id, { photosImported: imported.length, ...skipped });
        }
        await data.updatePhotoImport(imp.id, { ...skipped });
        if (check && imported.length) {
          await runChecks(event.id, imported, (run) =>
            data.updatePhotoImport(imp.id, { photosChecked: run.checked, photosFlagged: run.flagged }).then(() => undefined),
          );
        }
        await data.updatePhotoImport(imp.id, { status: "done", finishedAt: new Date().toISOString() });
        if (imported.length) publish(event.id, "photos"); // gallery clients refetch (SSE)
      } catch (err) {
        console.error("[photos] import failed:", err);
        await data.updatePhotoImport(imp.id, {
          ...skipped,
          status: "failed",
          error: err instanceof HttpError ? err.message : "The import failed",
          finishedAt: new Date().toISOString(),
        });
      } finally {
        running.delete(event.id);
      }
    })();
    return imp;
  } catch (err) {
    running.delete(event.id);
    throw err;
  }
}
