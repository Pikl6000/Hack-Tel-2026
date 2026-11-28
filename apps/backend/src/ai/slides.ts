import fs from "node:fs/promises";
import path from "node:path";
import { extractText } from "unpdf";
import { safeDownload } from "../lib/safe-fetch";

/**
 * Text of the slides a session links to (`Session.slidesUrl`, decision 2026-11-28:
 * the assistant reads both `slidesUrl` PDFs and the `materials` table).
 *
 * - `/slides/x.pdf` (a file served by the frontend) is read from the frontend's
 *   `public/` folder: `SLIDES_DIR`, or `apps/frontend/public` in the monorepo / dev container.
 * - `https://…/x.pdf` is downloaded (max 20 MB, 15 s) from public addresses only (no SSRF).
 * Other links (web pages, Google Slides…) have no readable text and are skipped.
 * Results are cached in memory per URL, so the index refresh stays cheap.
 */
const MAX_BYTES = 20 * 1024 * 1024;
const cache = new Map<string, Promise<string | null>>();

function publicDirs() {
  const dirs = [
    process.env.SLIDES_DIR,
    path.resolve(process.cwd(), "../frontend/public"), // npm run dev -w @hacktel/backend
    path.resolve(process.cwd(), "apps/frontend/public"), // repo root
    "/app/apps/frontend/public", // dev container (sources are mounted)
  ];
  return [...new Set(dirs.filter((d): d is string => Boolean(d)))];
}

async function readLocal(urlPath: string) {
  const rel = decodeURIComponent(urlPath.split(/[?#]/)[0]).replace(/^[/\\]+/, "");
  for (const dir of publicDirs()) {
    const root = path.resolve(dir);
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep)) return null; // never leave the public folder
    try {
      return new Uint8Array(await fs.readFile(file));
    } catch {
      // try the next folder
    }
  }
  return null;
}

/** Public https/http PDFs only: no internal addresses, checked redirects, hard size cap (lib/safe-fetch.ts). */
const download = (url: string) => safeDownload(url, { maxBytes: MAX_BYTES, timeoutMs: 15_000 });

async function load(url: string): Promise<string | null> {
  if (!/\.pdf($|[?#])/i.test(url)) return null;
  const bytes = /^https?:\/\//i.test(url) ? await download(url) : url.startsWith("/") ? await readLocal(url) : null;
  if (!bytes) return null;
  const { text } = await extractText(bytes, { mergePages: false });
  // Same "[Slide n]" format as materials.extractedText, so chunking keeps whole slides.
  const slides = text.map((t, i) => `[Slide ${i + 1}] ${t.replace(/\s*\n\s*/g, " / ").trim()}`);
  const joined = slides.join("\n").trim();
  return joined.length > 20 ? joined : null;
}

/** Slide text of a `slidesUrl`, or null when it is not a readable PDF. Never throws. */
export function slidesText(url: string | undefined): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  let job = cache.get(url);
  if (!job) {
    job = load(url).catch((err) => {
      console.warn(`[ai] could not read slides ${url}:`, err instanceof Error ? err.message : err);
      cache.delete(url); // retry on the next refresh
      return null;
    });
    cache.set(url, job);
  }
  return job;
}
