import { Hono } from "hono";
import {
  MATERIAL_MAX_BYTES,
  MATERIAL_PDF,
  MATERIAL_TYPES,
  MaterialMetaInput,
  type MaterialDto,
  type MaterialResponse,
  type MaterialsResponse,
} from "@hacktel/shared";
import { adminsReady, data } from "../data";
import {
  HttpError,
  canAccessEvent,
  currentAdmin,
  currentAttendee,
  currentAttendeeForEvent,
  eventOr404,
  getNow,
  requireEventEditor,
  visibleEventOr404,
} from "../lib/http";
import { publish } from "../lib/live";
import { ensureIndexed } from "../ai/indexer";
import { materialFileType } from "../lib/material-files";
import type { Material } from "@hacktel/shared";

/**
 * Event materials (#125): an organizer uploads PDF/PPTX presentations, everybody who can see
 * the event downloads them. The bytes live in the file volume (`storageKey` in the row), so the
 * browser only ever sees `/api/materials/:id/file`.
 */

/** The storage path never leaves the server. */
const materialDto = (m: Material): MaterialDto => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { storageKey, extractedText, ...rest } = m;
  return { ...rest, url: `/api/materials/${m.id}/file` };
};

const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, "").slice(0, 150) || "Presentation";

/** Materials of one event; drafts stay hidden like every other event resource. */
export const eventMaterials = new Hono();

eventMaterials.get("/:slug/materials", async (c) => {
  const event = await visibleEventOr404(c, c.req.param("slug"));
  const sessionId = c.req.query("sessionId");
  const materials = await data.listMaterials(event.id);
  const filtered = sessionId ? materials.filter((m) => m.sessionId === sessionId) : materials;
  return c.json({ materials: filtered.map(materialDto) } satisfies MaterialsResponse);
});

eventMaterials.post("/:slug/materials", async (c) => {
  const event = await eventOr404(c.req.param("slug"));
  const me = await requireEventEditor(c, event);

  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Missing file");
  if (file.type && file.type !== "application/octet-stream" && !(MATERIAL_TYPES as readonly string[]).includes(file.type)) {
    throw new HttpError(400, "Only PDF or PPTX files");
  }
  if (file.size > MATERIAL_MAX_BYTES) throw new HttpError(413, "File too large (max 50 MB)");

  const meta = MaterialMetaInput.safeParse({
    title: form?.get("title") || undefined,
    description: form?.get("description") || undefined,
    sessionId: form?.get("sessionId") || undefined,
    kind: form?.get("kind") || undefined,
  });
  if (!meta.success) throw new HttpError(422, "Validation failed", meta.error.issues);

  if (meta.data.sessionId) {
    const session = await data.getSession(meta.data.sessionId);
    if (!session || session.eventId !== event.id) throw new HttpError(422, "Unknown session for this event");
  }

  const raw = Buffer.from(await file.arrayBuffer());
  if (!raw.byteLength) throw new HttpError(400, "The file is empty");
  const contentType = materialFileType(raw);
  if (!contentType) throw new HttpError(400, "Only PDF or PPTX files");

  const material = await data.addMaterial({
    eventId: event.id,
    uploader: me,
    sessionId: meta.data.sessionId,
    kind: meta.data.kind ?? "slides",
    title: meta.data.title ?? baseName(file.name),
    description: meta.data.description,
    fileName: file.name || `presentation.${contentType === MATERIAL_PDF ? "pdf" : "pptx"}`,
    contentType,
    data: raw,
    createdAt: getNow(c).now.toISOString(),
  });
  publish(event.id, "materials");
  // Best effort: the AI assistant picks the new text up on its next question (#23).
  void ensureIndexed(event.id).catch(() => undefined);
  return c.json({ material: materialDto(material) } satisfies MaterialResponse, 201);
});

/** Download; the file is public exactly when its event is. */
export const materials = new Hono();

materials.get("/:id/file", async (c) => {
  const material = await data.getMaterial(c.req.param("id"));
  if (!material) throw new HttpError(404, "Material not found");
  const event = (await data.listEvents()).find((e) => e.id === material.eventId);
  if (!event || !(await canAccessEvent(c, event))) throw new HttpError(404, "Material not found");
  const file = await data.getMaterialFile(material.id);
  if (!file) throw new HttpError(404, "Material not found");
  const isDraftEvent = (event.status ?? "published") === "draft";
  return c.body(new Uint8Array(file.data), 200, {
    "Content-Type": material.contentType,
    // Downloads keep the organizer's file name; ASCII fallback plus RFC 5987 for non-ASCII.
    "Content-Disposition": `attachment; filename="${material.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(material.fileName)}`,
    "Cache-Control": isDraftEvent ? "private, no-store" : "public, max-age=300",
    // Lets the browser show a progress/size without a second request.
    "Content-Length": String(file.data.byteLength),
  });
});

/** Organizer or platform admin deletes a presentation; the row and the bytes go together. */
materials.delete("/:id", async (c) => {
  await adminsReady;
  const materialId = c.req.param("id");
  const material = await data.getMaterial(materialId);
  const admin = await currentAdmin(c);
  if (admin) {
    if (!material || !(await data.deleteMaterial(materialId, material.eventId))) {
      throw new HttpError(404, "Material not found");
    }
    publish(material.eventId, "materials");
    return c.json({ ok: true });
  }
  const base = await currentAttendee(c);
  if (!base) throw new HttpError(401, "Not signed in");
  if (!material) {
    if (base.role !== "organizer") throw new HttpError(403, "Organizers only");
    throw new HttpError(404, "Material not found");
  }
  const me = await currentAttendeeForEvent(c, material.eventId);
  if (me?.role !== "organizer") {
    if (base.role === "organizer") throw new HttpError(404, "Material not found");
    throw new HttpError(403, "Organizers only");
  }
  if (!(await data.deleteMaterial(materialId, material.eventId))) throw new HttpError(404, "Material not found");
  publish(material.eventId, "materials");
  return c.json({ ok: true });
});
