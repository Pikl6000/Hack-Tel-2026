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
/** Other images are listed too (like Drive's `mimeType contains 'image/'`), so the import can report them as skipped (#151). */
const OTHER_IMAGE_TYPES: Record<string, string> = {
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".gif": "image/gif",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
};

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
              const ext = path.extname(e.name).toLowerCase();
              const type = EXT_TYPES[ext] ?? OTHER_IMAGE_TYPES[ext];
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

type DriveErrorBody = {
  error?: { code?: number; message?: string; status?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
};

/** Drive / Google API error reasons that mean the server's GOOGLE_API_KEY (or its project) is the problem, not the folder. */
const KEY_INVALID = new Set(["keyInvalid", "API_KEY_INVALID"]);
const API_DISABLED = new Set(["accessNotConfigured", "SERVICE_DISABLED"]);
const KEY_RESTRICTED = new Set([
  "ipRefererBlocked",
  "API_KEY_HTTP_REFERRER_BLOCKED",
  "API_KEY_IP_ADDRESS_BLOCKED",
  "API_KEY_ANDROID_APP_BLOCKED",
  "API_KEY_IOS_APP_BLOCKED",
  "API_KEY_SERVICE_BLOCKED",
]);
const QUOTA = new Set([
  "dailyLimitExceeded",
  "userRateLimitExceeded",
  "rateLimitExceeded",
  "quotaExceeded",
  "dailyLimitExceededUnreg",
  "RATE_LIMIT_EXCEEDED",
  "RESOURCE_EXHAUSTED",
]);

/** Drive's per-file download limit (a popular file), not the key's quota. */
const DOWNLOAD_QUOTA = new Set(["downloadQuotaExceeded"]);

/**
 * Turns a failed Drive API answer into an error the organizer can act on (#151):
 * a bad or restricted GOOGLE_API_KEY, the Drive API not enabled, the quota, or
 * (only then) a folder / file that is not shared as "Anyone with the link".
 * The organizer sees our message; Google's own answer goes to the server log.
 */
export function driveError(status: number, body: DriveErrorBody | null, target: "folder" | "file"): HttpError {
  // Any JSON may come back (a proxy, a WAF), so read the Google shape defensively.
  const error = body && typeof body === "object" && body.error && typeof body.error === "object" ? body.error : undefined;
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
  const reasons = [...list(error?.errors), ...list(error?.details)].map((e) =>
    e && typeof e === "object" && typeof (e as { reason?: unknown }).reason === "string" ? (e as { reason: string }).reason : "",
  );
  if (typeof error?.status === "string") reasons.push(error.status);
  const message = typeof error?.message === "string" ? error.message : "";
  const has = (set: Set<string>) => reasons.some((r) => set.has(r));

  if (has(API_DISABLED)) {
    return new HttpError(503, "The Google Drive API is not enabled for the server's GOOGLE_API_KEY project: enable it in Google Cloud Console");
  }
  if (has(KEY_RESTRICTED)) {
    return new HttpError(503, "The server's GOOGLE_API_KEY is restricted and may not call the Google Drive API: allow the Drive API (and this server) in the key's restrictions");
  }
  if (has(DOWNLOAD_QUOTA)) {
    return new HttpError(503, "Google Drive's download limit for a photo in the folder was reached: try again later");
  }
  if (status === 429 || has(QUOTA)) {
    return new HttpError(503, "Google Drive quota or rate limit reached for the server's GOOGLE_API_KEY: try again later");
  }
  if ((status === 400 || status === 401 || status === 403) && (has(KEY_INVALID) || /api key/i.test(message))) {
    return new HttpError(503, "Google Drive rejected the server's GOOGLE_API_KEY: check that the key is valid");
  }
  if (status === 403 || status === 404) {
    return target === "folder"
      ? new HttpError(422, "The Drive folder is not reachable: check the link and share the folder as \"Anyone with the link\"")
      : new HttpError(422, "A photo in the Drive folder could not be downloaded: share the files as \"Anyone with the link\" and allow viewers to download");
  }
  return new HttpError(503, `Google Drive answered ${status}`);
}

function driveSource(folderId: string): PhotoSource {
  const key = process.env.GOOGLE_API_KEY;
  if (!key) throw new HttpError(503, "Google Drive import needs GOOGLE_API_KEY on the server");
  const api = (process.env.GOOGLE_DRIVE_API_URL ?? "https://www.googleapis.com/drive/v3").replace(/\/$/, "");
  const call = async (pathAndQuery: string, target: "folder" | "file") => {
    const res = await fetch(`${api}${pathAndQuery}${pathAndQuery.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      let body: DriveErrorBody | null = null;
      try {
        body = JSON.parse(text) as DriveErrorBody;
      } catch {
        // not JSON
      }
      // Google's answer (never the key: the URL is logged without its query).
      // Never log the key, even if a proxy's error page echoes the whole URL.
      const logged = (body ? JSON.stringify(body) : text.replace(/\s+/g, " ")).replaceAll(encodeURIComponent(key), "[GOOGLE_API_KEY]").replaceAll(key, "[GOOGLE_API_KEY]");
      console.error(`[photos] Google Drive answered ${res.status} for ${pathAndQuery.split("?")[0]}: ${logged.slice(0, 2000)}`);
      throw driveError(res.status, body, target);
    }
    return res;
  };
  return {
    provider: "google_drive",
    async list() {
      // A private folder is not an error for files.list (it just returns nothing), so check
      // the folder itself first: without "Anyone with the link" Drive answers 404 here.
      const folder = (await (await call(`/files/${encodeURIComponent(folderId)}?fields=mimeType&supportsAllDrives=true`, "folder")).json()) as { mimeType?: string };
      if (folder.mimeType !== "application/vnd.google-apps.folder") throw new HttpError(422, "The link is not a Google Drive folder");
      const files: SourceFile[] = [];
      let pageToken = "";
      do {
        const q = encodeURIComponent(`'${folderId}' in parents and trashed = false and mimeType contains 'image/'`);
        const url = `/files?q=${q}&fields=nextPageToken,files(id,name,mimeType,size)&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
        const body = (await (await call(url, "folder")).json()) as { nextPageToken?: string; files: { id: string; name: string; mimeType: string; size?: string }[] };
        for (const f of body.files) files.push({ externalId: f.id, name: f.name, contentType: f.mimeType, size: Number(f.size ?? 0) });
        pageToken = body.nextPageToken ?? "";
      } while (pageToken && files.length < MAX_FILES);
      return files.slice(0, MAX_FILES);
    },
    async download(file) {
      const res = await call(`/files/${encodeURIComponent(file.externalId)}?alt=media&supportsAllDrives=true`, "file");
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
