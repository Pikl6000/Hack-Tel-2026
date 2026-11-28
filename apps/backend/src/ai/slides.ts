import fs from "node:fs/promises";
import path from "node:path";
import { extractText } from "unpdf";

/**
 * Text of the slides a session links to (`Session.slidesUrl`, decision 2026-11-28:
 * the assistant reads both `slidesUrl` PDFs and the `materials` table).
 *
 * - `/slides/x.pdf` (a file served by the frontend) is read from the frontend's
 *   `public/` folder: `SLIDES_DIR`, or `apps/frontend/public` in the monorepo / dev container.
 * - `https://…/x.pdf` is downloaded (max 20 MB, 15 s).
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
  const rel = path.normalize(decodeURIComponent(urlPath.split(/[?#]/)[0])).replace(/^([/\\])+/, "");
  if (rel.startsWith("..")) return null; // never leave the public folder
  for (const dir of publicDirs()) {
    try {
      return new Uint8Array(await fs.readFile(path.join(dir, rel)));
    } catch {
      // try the next folder
    }
  }
  return null;
}

async function download(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "follow" });
  if (!res.ok) return null;
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength > MAX_BYTES ? null : buf;
}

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
