import type { Material } from "@hacktel/shared";
import { readSeedFile } from "./seed-photos";

/**
 * Demo materials: the organizer's presentations in db/seed/files/materials/<eventId>/<id>.pptx
 * (licences in db/seed/files/ATTRIBUTION.md). Same ids, titles and slide text as the rows in
 * the PostgreSQL seed (db/seed/generate-seed-sql.ts + materials-text.json). The bytes are not
 * kept in the JSON store; both stores read them from the seed folder on demand.
 */
const SEED_MATERIALS: [id: string, sessionId: string | null, title: string, description: string, fileName: string][] =
  [
    [
      "mat-2",
      null,
      "Let's talk about cats in English",
      "Bonus deck from the networking reception: coat colours and patterns of cats in English, with a Kahoot quiz (slides in Ukrainian and English).",
      "cats-in-english.pptx",
    ],
  ];

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export function createSeedMaterials(eventId: string, uploaderId: string): Material[] {
  return SEED_MATERIALS.map(([id, sessionId, title, description, fileName]) => {
    const storageKey = `materials/${eventId}/${id}.pptx`;
    return {
      id,
      eventId,
      ...(sessionId ? { sessionId } : {}),
      kind: "slides",
      title,
      description,
      fileName,
      storageKey,
      contentType: PPTX,
      // The schema wants > 0; without the seed folder (unit tests) fall back to 1 byte.
      sizeBytes: readSeedFile(storageKey)?.byteLength ?? 1,
      uploaderId,
      createdAt: "2027-05-12T18:00:00+02:00",
    };
  });
}
