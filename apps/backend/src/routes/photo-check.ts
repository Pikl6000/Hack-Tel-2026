import { Hono, type Context } from "hono";
import {
  DEFAULT_PHOTO_RETENTION_DAYS,
  type Photo,
  type PhotoCheckRun,
  type PhotoDto,
  PhotoCheckSettingsInput,
  type PhotoCheckSettingsResponse,
  PhotoImportInput,
  type PhotoImportResponse,
  type PhotoMarker,
  PhotoMarkerUpdateInput,
  PhotoRetentionInput,
  type PhotoRetentionResponse,
  PhotoReviewInput,
  type PhotoReviewResponse,
  photosAvailableUntil,
} from "@hacktel/shared";
import { adminsReady, data } from "../data";
import { checkPhoto, checkRunStatus, requireStickerPhoto, runChecks } from "../ai/photo-check";
import { HttpError, currentAdmin, currentAttendee, currentAttendeeForEvent, eventOr404, getNow, parseJson, requireEventEditor } from "../lib/http";
import { detectImageType } from "../lib/images";
import { publish } from "../lib/live";
import { startImport } from "../lib/photo-import";
import { expireEventPhotos } from "../lib/photo-retention";

/**
 * "NO PHOTO" sticker check for organizers (#89, docs/PHOTO_CHECK.md). All routes
 * are for the organizer of the photo's / marker's event only.
 */
export const photoCheck = new Hono();

const MARKER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MARKER_BYTES = 10 * 1024 * 1024;

const markerDto = (m: PhotoMarker) => ({ ...m, url: `/api/photo-markers/${m.id}/image` });
const photoDto = (p: Photo): PhotoDto => ({ ...p, url: `/api/photos/${p.id}`, thumbUrl: `/api/photos/${p.id}?size=thumb` });

async function organizerOf(c: Context) {
  const event = await eventOr404(c.req.param("slug")!);
  const me = await requireEventEditor(c, event);
  return { me, event };
}

/** Platform admin or organizer of the event the photo belongs to; 404 for photos of other events. */
async function organizerOfPhoto(c: Context) {
  await adminsReady;
  const photoId = c.req.param("id")!;
  const admin = await currentAdmin(c);
  if (admin) {
    for (const event of await data.listEvents()) {
      const photo = (await data.listPhotos(event.id)).find((p) => p.id === photoId);
      if (photo) return { me: { id: admin.id, name: admin.name }, photo };
    }
    throw new HttpError(404, "Photo not found");
  }
  const base = await currentAttendee(c);
  if (!base) throw new HttpError(401, "Not signed in");
  for (const event of await data.listEvents()) {
    const photo = (await data.listPhotos(event.id)).find((p) => p.id === photoId);
    if (!photo) continue;
    const me = await currentAttendeeForEvent(c, event.id);
    if (me?.role === "organizer") return { me, photo };
    if (base.role === "organizer") throw new HttpError(404, "Photo not found");
    throw new HttpError(403, "Organizers only");
  }
  if (base.role !== "organizer") throw new HttpError(403, "Organizers only");
  throw new HttpError(404, "Photo not found");
}

/** Platform admin or organizer of the event a sticker marker belongs to. */
async function organizerOfMarker(c: Context) {
  await adminsReady;
  const markerId = c.req.param("id")!;
  const file = await data.getPhotoMarkerFile(markerId);
  const admin = await currentAdmin(c);
  if (admin) {
    if (!file) throw new HttpError(404, "Sticker photo not found");
    return { eventId: file.marker.eventId, file };
  }
  const base = await currentAttendee(c);
  if (!base) throw new HttpError(401, "Not signed in");
  if (!file) {
    if (base.role !== "organizer") throw new HttpError(403, "Organizers only");
    throw new HttpError(404, "Sticker photo not found");
  }
  const me = await currentAttendeeForEvent(c, file.marker.eventId);
  if (me?.role === "organizer") return { eventId: file.marker.eventId, file };
  if (base.role === "organizer") throw new HttpError(404, "Sticker photo not found");
  throw new HttpError(403, "Organizers only");
}

async function settings(eventId: string, enabled: boolean): Promise<PhotoCheckSettingsResponse> {
  return { enabled, markers: (await data.listPhotoMarkers(eventId)).map(markerDto) };
}

/* ---------- settings: the "additional photo control" flag + sticker photos ---------- */

photoCheck.get("/events/:slug/photo-check", async (c) => {
  const { event } = await organizerOf(c);
  return c.json(await settings(event.id, Boolean(event.photoCheckEnabled)));
});

photoCheck.put("/events/:slug/photo-check", async (c) => {
  const { event } = await organizerOf(c);
  const { enabled } = await parseJson(c, PhotoCheckSettingsInput);
  await data.updateEvent(event.id, { photoCheckEnabled: enabled });
  return c.json(await settings(event.id, enabled));
});

photoCheck.put("/events/:slug/photo-retention", async (c) => {
  const { event } = await organizerOf(c);
  const { photoRetentionDays } = await parseJson(c, PhotoRetentionInput);
  const updated = (await data.updateEvent(event.id, { photoRetentionDays })) ?? { ...event, photoRetentionDays };
  await expireEventPhotos(updated);
  publish(event.id, "event");
  publish(event.id, "photos");
  const days = updated.photoRetentionDays ?? DEFAULT_PHOTO_RETENTION_DAYS;
  return c.json({
    photoRetentionDays: days,
    availableUntil: photosAvailableUntil(updated),
  } satisfies PhotoRetentionResponse);
});

photoCheck.get("/events/:slug/photo-markers", async (c) => {
  const { event } = await organizerOf(c);
  return c.json({ markers: (await data.listPhotoMarkers(event.id)).map(markerDto) });
});

photoCheck.post("/events/:slug/photo-markers", async (c) => {
  const { me, event } = await organizerOf(c);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Missing file");
  if (file.type && file.type !== "application/octet-stream" && !MARKER_TYPES.includes(file.type)) {
    throw new HttpError(400, "Only JPEG, PNG or WebP images");
  }
  if (file.size > MAX_MARKER_BYTES) throw new HttpError(413, "Image too large (max 10 MB)");
  const raw = Buffer.from(await file.arrayBuffer());
  const detectedType = detectImageType(raw);
  if (!detectedType) throw new HttpError(400, "Only JPEG, PNG or WebP images");
  const label = String(form?.get("label") ?? "").trim().slice(0, 100) || "NO PHOTO sticker";
  const marker = await data.addPhotoMarker({
    eventId: event.id,
    label,
    contentType: detectedType,
    uploadedBy: me.id,
    data: raw,
  });
  return c.json({ marker: markerDto(marker) }, 201);
});

photoCheck.patch("/photo-markers/:id", async (c) => {
  const { eventId } = await organizerOfMarker(c);
  const patch = await parseJson(c, PhotoMarkerUpdateInput);
  const marker = await data.updatePhotoMarker(c.req.param("id"), eventId, patch);
  if (!marker) throw new HttpError(404, "Sticker photo not found");
  return c.json({ marker: markerDto(marker) });
});

photoCheck.get("/photo-markers/:id/image", async (c) => {
  const { file } = await organizerOfMarker(c);
  return c.body(new Uint8Array(file.data), 200, { "Content-Type": file.marker.contentType, "Cache-Control": "private, max-age=300" });
});

/* ---------- import from a shared folder ---------- */

photoCheck.post("/events/:slug/photo-imports", async (c) => {
  const { me, event } = await organizerOf(c);
  const input = await parseJson(c, PhotoImportInput);
  const sourceUrl = input.sourceUrl ?? event.photoSourceUrl;
  if (!sourceUrl) throw new HttpError(422, "Paste the link of the photo folder first");
  if (input.sessionId) {
    const session = await data.getSession(input.sessionId);
    if (!session || session.eventId !== event.id) throw new HttpError(404, "Session not found");
  }
  await requireStickerPhoto(event);
  if (input.sourceUrl && input.sourceUrl !== event.photoSourceUrl) await data.updateEvent(event.id, { photoSourceUrl: input.sourceUrl });
  const imp = await startImport(event, me, sourceUrl, getNow(c).now, input.sessionId);
  return c.json({ import: imp } satisfies PhotoImportResponse, 202);
});

photoCheck.get("/events/:slug/photo-imports", async (c) => {
  const { event } = await organizerOf(c);
  return c.json({ imports: await data.listPhotoImports(event.id) });
});

photoCheck.get("/events/:slug/photo-imports/:id", async (c) => {
  const { event } = await organizerOf(c);
  const imp = await data.getPhotoImport(c.req.param("id"));
  if (!imp || imp.eventId !== event.id) throw new HttpError(404, "Import not found");
  return c.json({ import: imp } satisfies PhotoImportResponse);
});

/* ---------- the AI check ---------- */

/** Checks every photo of the event still waiting for a check, in the background. */
photoCheck.post("/events/:slug/photo-checks", async (c) => {
  const { event } = await organizerOf(c);
  const pending = (await data.listPhotos(event.id)).filter((p) => p.status === "pending_check");
  if (!checkRunStatus(event.id).running) void runChecks(event.id, pending).then(() => publish(event.id, "photos"));
  return c.json(checkRunStatus(event.id) satisfies PhotoCheckRun, 202);
});

photoCheck.get("/events/:slug/photo-checks", async (c) => {
  const { event } = await organizerOf(c);
  return c.json(checkRunStatus(event.id) satisfies PhotoCheckRun);
});

photoCheck.post("/photos/:id/recheck", async (c) => {
  const { photo } = await organizerOfPhoto(c);
  if (photo.status === "discarded" || photo.status === "expired") throw new HttpError(409, "The photo file was deleted");
  const outcome = await checkPhoto(photo);
  if (outcome.status === "published") publish(photo.eventId, "photos");
  const updated = (await data.listPhotos(photo.eventId)).find((p) => p.id === photo.id)!;
  return c.json({ photo: photoDto(updated), error: outcome.error });
});

/* ---------- human review ---------- */

photoCheck.get("/events/:slug/photos/review", async (c) => {
  const { event } = await organizerOf(c);
  await expireEventPhotos(event);
  const markers = new Map((await data.listPhotoMarkers(event.id)).map((m) => [m.id, m.label]));
  const photos = (await data.listPhotos(event.id))
    .filter((p) => p.status === "flagged" || p.status === "pending_check")
    .map((p) => ({ ...photoDto(p), markerLabel: p.markerId ? markers.get(p.markerId) : undefined }));
  return c.json({ photos } satisfies PhotoReviewResponse);
});

photoCheck.post("/photos/:id/review", async (c) => {
  const { me, photo } = await organizerOfPhoto(c);
  const { decision } = await parseJson(c, PhotoReviewInput);
  if (photo.status === "discarded" || photo.status === "expired") throw new HttpError(409, "The photo was already deleted");
  const reviewedAt = new Date().toISOString();
  if (decision === "delete") await data.deletePhotoFile(photo.id);
  const updated = await data.updatePhoto(photo.id, {
    status: decision === "keep" ? "published" : "discarded",
    reviewedBy: me.id,
    reviewedAt,
    ...(decision === "delete" && { fileDeletedAt: reviewedAt }),
  });
  publish(photo.eventId, "photos");
  return c.json({ photo: photoDto(updated!) });
});
