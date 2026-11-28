import fs from "node:fs";
import path from "node:path";
import type { Photo } from "@hacktel/shared";

/**
 * Demo gallery: the 10 CC0 conference photos in db/seed/files/photos/<eventId>/ph-N.jpg
 * (licences in db/seed/files/ATTRIBUTION.md). Same ids, captions and sessions as the
 * published photos in the PostgreSQL seed (db/seed/generate-seed-sql.ts).
 */
const SEED_PHOTOS: [id: string, sessionId: string | null, caption: string, localTime: string][] = [
  ["ph-1", "s-3", "Full house for the opening keynote", "09:41"],
  ["ph-2", "s-3", "Keynote livestream camera, ready to roll", "09:35"],
  ["ph-3", "s-2", "Stage lights on before the opening", "08:52"],
  ["ph-4", null, "Slides up, podium ready for the next talk", "11:24"],
  ["ph-5", null, "Main Stage, a few minutes before it filled up", "08:40"],
  ["ph-6", "s-10", "Q&A mic is open for questions", "12:02"],
  ["ph-7", "s-1", "Badge picked up, coffee in hand", "08:15"],
  ["ph-8", "s-12", "Lunch break, phones down for a minute", "12:40"],
  ["ph-9", "s-16", "Laptops out at the AI agent workshop", "13:30"],
  ["ph-10", "s-8", "Live captions running in the workshop room", "10:48"],
];

export function createSeedPhotos(eventId: string, uploaderId: string, uploaderName: string): Photo[] {
  return SEED_PHOTOS.map(([id, sessionId, caption, time]) => ({
    id,
    eventId,
    ...(sessionId ? { sessionId } : {}),
    uploaderId,
    uploaderName,
    caption,
    contentType: "image/jpeg",
    createdAt: `2027-05-12T${time}:00+02:00`,
    storageKey: `photos/${eventId}/${id}.jpg`,
  }));
}

/**
 * Where the demo files live. SEED_FILES_DIR is set in Docker; locally the backend runs
 * from apps/backend (npm -w) or from the repo root.
 */
function seedFilesDir(): string | undefined {
  const candidates = [
    process.env.SEED_FILES_DIR,
    path.resolve(process.cwd(), "../../db/seed/files"),
    path.resolve(process.cwd(), "db/seed/files"),
  ];
  return candidates.find((dir) => dir && fs.existsSync(dir));
}

/** Bytes of a seeded file by its storageKey, or undefined when the seed files are not available. */
export function readSeedFile(storageKey: string): Buffer | undefined {
  // Only plain relative keys like photos/<eventId>/ph-1.jpg; never leave the seed folder.
  if (path.isAbsolute(storageKey) || storageKey.split(/[\\/]/).includes("..")) return undefined;
  const dir = seedFilesDir();
  if (!dir) return undefined;
  try {
    return fs.readFileSync(path.join(dir, storageKey));
  } catch {
    return undefined;
  }
}
