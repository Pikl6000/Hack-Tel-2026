import fs from "node:fs/promises";
import path from "node:path";
import { HttpError } from "./http";

/**
 * Where an organizer's photo import comes from (#89, docs/PHOTO_CHECK.md).
 *
 * - Google Drive: a folder shared as "anyone with the link", read with the Drive
 *   API and GOOGLE_API_KEY (no sign-in). Only image files directly in the folder.
 * - Local (demo): `local:<folder>`, a folder under PHOTO_IMPORT_DIR on the server,
 *   e.g. `local:ev-techforward-2027` with the 14 seed photos. No key needed.
 */

export type SourceFile = { externalId: string; name: string; contentType: string; size: number };
export type PhotoSource = {
  provider: "google_drive" | "local";
  list(): Promise<SourceFile[]>;
  download(file: SourceFile): Promise<Buffer>;
};

export const IMPORT_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Imports keep originals up to 10 MB (docs/DATABASE.md: photos ≤ 10 MB). */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 200;

const EXT_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function localRoots() {
  return [
    process.env.PHOTO_IMPORT_DIR,
    // The demo seed files (SEED_FILES_DIR in Docker: /app/db/seed/files in dev, /app/seed-files in production).
    process.env.SEED_FILES_DIR && path.join(process.env.SEED_FILES_DIR, "photos"),
    path.resolve(process.cwd(), "../../db/seed/files/photos"), // npm run dev -w @hacktel/backend
    path.resolve(process.cwd(), "db/seed/files/photos"), // repo root
  ].filter((d): d is string => Boolean(d));
}

async function localSource(name: string): Promise<PhotoSource> {
  if (!/^[\w.-]{1,100}$/.test(name) || name.startsWith(".")) throw new HttpError(422, "Invalid local folder name");
  for (const root of localRoots()) {
    const dir = path.join(root, name);
    try {
      if ((await fs.stat(dir)).isDirectory()) {
        return {
          provider: "local",
          async list() {
            const entries = await fs.readdir(dir, { withFileTypes: true });
            const files: SourceFile[] = [];
            for (const e of entries) {
              const type = EXT_TYPES[path.extname(e.name).toLowerCase()];
              if (!e.isFile() || !type) continue;
              files.push({ externalId: `local:${name}/${e.name}`, name: e.name, contentType: type, size: (await fs.stat(path.join(dir, e.name))).size });
            }
            // Natural order: ph-2 before ph-10.
            return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, MAX_FILES);
          },
          download: (file) => fs.readFile(path.join(dir, file.name)),
        };
      }
    } catch {
      // try the next root
    }
  }
  throw new HttpError(404, `Local photo folder "${name}" not found on the server`);
}

/** Folder id from https://drive.google.com/drive/folders/<id>?usp=sharing or …/open?id=<id>. */
export function driveFolderId(url: string): string | null {
  const m = url.match(/\/folders\/([\w-]{10,})/) ?? url.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

function driveSource(folderId: string): PhotoSource {
  const key = process.env.GOOGLE_API_KEY;
  if (!key) throw new HttpError(503, "Google Drive import needs GOOGLE_API_KEY on the server");
  const api = (process.env.GOOGLE_DRIVE_API_URL ?? "https://www.googleapis.com/drive/v3").replace(/\/$/, "");
  const call = async (url: string) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (res.status === 404 || res.status === 403) {
      throw new HttpError(422, "The Drive folder is not reachable: share it as \"Anyone with the link\"");
    }
    if (!res.ok) throw new HttpError(503, `Google Drive answered ${res.status}`);
    return res;
  };
  return {
    provider: "google_drive",
    async list() {
      // A private folder is not an error for files.list (it just returns nothing), so check
      // the folder itself first: without "Anyone with the link" Drive answers 404 here.
      const folder = (await (await call(`${api}/files/${encodeURIComponent(folderId)}?fields=mimeType&supportsAllDrives=true&key=${key}`)).json()) as { mimeType?: string };
      if (folder.mimeType !== "application/vnd.google-apps.folder") throw new HttpError(422, "The link is not a Google Drive folder");
      const files: SourceFile[] = [];
      let pageToken = "";
      do {
        const q = encodeURIComponent(`'${folderId}' in parents and trashed = false and mimeType contains 'image/'`);
        const url = `${api}/files?q=${q}&fields=nextPageToken,files(id,name,mimeType,size)&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${key}${pageToken ? `&pageToken=${pageToken}` : ""}`;
        const body = (await (await call(url)).json()) as { nextPageToken?: string; files: { id: string; name: string; mimeType: string; size?: string }[] };
        for (const f of body.files) files.push({ externalId: f.id, name: f.name, contentType: f.mimeType, size: Number(f.size ?? 0) });
        pageToken = body.nextPageToken ?? "";
      } while (pageToken && files.length < MAX_FILES);
      return files.slice(0, MAX_FILES);
    },
    async download(file) {
      const res = await call(`${api}/files/${encodeURIComponent(file.externalId)}?alt=media&supportsAllDrives=true&key=${key}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

export async function openPhotoSource(sourceUrl: string): Promise<PhotoSource> {
  if (sourceUrl.startsWith("local:")) return localSource(sourceUrl.slice("local:".length));
  const folderId = /^https:\/\/drive\.google\.com\//.test(sourceUrl) ? driveFolderId(sourceUrl) : null;
  if (!folderId) throw new HttpError(422, "Use a shared Google Drive folder link (https://drive.google.com/drive/folders/…) or local:<folder>");
  return driveSource(folderId);
}
