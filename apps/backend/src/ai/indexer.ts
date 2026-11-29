import { createHash } from "node:crypto";
import { embed, embedMany } from "ai";
import { data } from "../data";
import { chunkText } from "./chunking";
import { aiConfig, embeddingModel, ragEnabled } from "./config";
import { recordUsage } from "./usage";
import { slidesText } from "./slides";
import {
  type Chunk,
  chunkId,
  deleteChunksExcept,
  ensureVectorSchema,
  listMaterials,
  storedHashes,
  upsertChunks,
} from "./vector-store";

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

/** Everything of one event that the assistant can search by meaning. */
async function collectChunks(eventId: string): Promise<Chunk[]> {
  const [sessions, speakers, materials] = await Promise.all([
    data.listSessions(eventId),
    data.listSpeakers(eventId),
    listMaterials(eventId),
  ]);
  const speakerName = new Map(speakers.map((s) => [s.id, s.name]));
  const out: Chunk[] = [];

  for (const s of sessions) {
    if (s.type === "break") continue;
    const names = s.speakerIds.map((id) => speakerName.get(id)).filter(Boolean).join(", ");
    const content = [`Session: ${s.title}`, names && `Speakers: ${names}`, s.description].filter(Boolean).join("\n");
    out.push({ eventId, sourceType: "session", sourceId: s.id, chunkIndex: 0, content, contentHash: hash(content) });
  }

  // Slides linked from sessions (slidesUrl PDFs), read once and cached.
  const slideTexts = await Promise.all(sessions.map((s) => slidesText(s.slidesUrl)));
  sessions.forEach((s, idx) => {
    const text = slideTexts[idx];
    if (!text) return;
    const header = `Slides of session: ${s.title}`;
    chunkText(text).forEach((piece, i) => {
      const content = `${header}
${piece}`;
      out.push({ eventId, sourceType: "slides", sourceId: s.id, chunkIndex: i, content, contentHash: hash(content) });
    });
  });

  for (const m of materials) {
    const header = `Material: ${m.title}${m.description ? `\n${m.description}` : ""}`;
    const pieces = m.extractedText ? chunkText(m.extractedText) : [];
    // Without extracted text the title and description are still searchable.
    const texts = pieces.length ? pieces.map((p) => `${header}\n${p}`) : [header];
    texts.forEach((content, i) =>
      out.push({ eventId, sourceType: "material", sourceId: m.id, chunkIndex: i, content, contentHash: hash(content) }),
    );
  }
  return out;
}

/** Embeds new or changed chunks of the event and drops stale ones. Unchanged text is not re-embedded. */
export async function indexEvent(eventId: string) {
  const chunks = await collectChunks(eventId);
  const stored = await storedHashes(eventId);
  const changed = chunks.filter((c) => stored.get(chunkId(c)) !== c.contentHash);
  if (changed.length) {
    const started = Date.now();
    const { embeddings, usage } = await embedMany({
      model: embeddingModel(),
      values: changed.map((c) => c.content),
      maxParallelCalls: 2,
    });
    recordUsage("embeddings", aiConfig.embeddingModel, { inputTokens: usage.tokens }, Date.now() - started);
    await upsertChunks(changed.map((c, i) => ({ ...c, embedding: embeddings[i] })));
  }
  await deleteChunksExcept(eventId, chunks.map(chunkId));
  return { total: chunks.length, embedded: changed.length };
}

export async function embedQuery(text: string) {
  const started = Date.now();
  const { embedding, usage } = await embed({ model: embeddingModel(), value: text });
  recordUsage("embeddings", aiConfig.embeddingModel, { inputTokens: usage.tokens }, Date.now() - started);
  return embedding;
}

/**
 * Called once at startup. Never blocks or crashes the API: without a key or a
 * database the assistant simply answers without slide search.
 */
export async function startIndexing() {
  if (!ragEnabled()) {
    console.log("[ai] slide search off (needs AI_BASE_URL, AI_API_KEY and DATABASE_URL)");
    return;
  }
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await ensureVectorSchema();
      for (const event of await data.listEvents()) {
        const r = await indexEvent(event.id);
        lastCheck.set(event.id, Date.now());
        console.log(`[ai] indexed ${event.slug}: ${r.total} chunks, ${r.embedded} embedded`);
      }
      return;
    } catch (err) {
      console.warn(`[ai] indexing failed (attempt ${attempt}/5):`, err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
}

/** How often a chat question may trigger a change check of the event's index. */
const REFRESH_MS = 60_000;
const lastCheck = new Map<string, number>();
const running = new Map<string, Promise<unknown>>();
let schemaReady: Promise<void> | undefined;

/**
 * Keeps the index fresh without a reindex endpoint (decision 2026-11-28): before
 * an answer, at most once a minute per event, new or changed sessions and
 * materials are embedded. Unchanged text costs one hash comparison. Failures
 * never block the answer; the chat then searches the last good index.
 */
export async function ensureIndexed(eventId: string) {
  if (!ragEnabled()) return;
  const last = lastCheck.get(eventId) ?? 0;
  if (Date.now() - last < REFRESH_MS) return running.get(eventId);
  lastCheck.set(eventId, Date.now());
  const job = (async () => {
    schemaReady ??= ensureVectorSchema().catch((err) => {
      schemaReady = undefined;
      throw err;
    });
    await schemaReady;
    const r = await indexEvent(eventId);
    if (r.embedded) console.log(`[ai] refreshed index of ${eventId}: ${r.embedded} of ${r.total} chunks embedded`);
  })()
    .catch((err) => console.warn("[ai] index refresh failed:", err instanceof Error ? err.message : err))
    .finally(() => running.delete(eventId));
  running.set(eventId, job);
  return job;
}

/** Forget index refresh timestamps (used after demo reset). */
export function resetIndexCache() {
  lastCheck.clear();
}
