import pg from "pg";
import type { Material } from "@hacktel/shared";
import { aiConfig } from "./config";

/**
 * Postgres + pgvector side of the AI assistant (#23).
 *
 * The rest of the app still runs on DataAdapter (MockStore), so this module only
 * owns what the assistant needs from the database:
 *   - `materials` (from db/init/01_schema.sql): presentations with cached slide text,
 *   - `ai_chunks` (created here): text chunks of materials, session slide PDFs and sessions with their embeddings.
 * The schema is created idempotently at startup, so existing Postgres volumes get it too.
 */

/** material = `materials` table, slides = PDF behind `Session.slidesUrl`, session = title + description. */
export type ChunkSource = "material" | "slides" | "session";

export type Chunk = {
  eventId: string;
  sourceType: ChunkSource;
  sourceId: string;
  chunkIndex: number;
  content: string;
  contentHash: string;
};

export type ChunkHit = Omit<Chunk, "contentHash"> & { score: number };

let pool: pg.Pool | undefined;

function db() {
  if (!aiConfig.databaseUrl) throw new Error("DATABASE_URL is not set");
  pool ??= new pg.Pool({ connectionString: aiConfig.databaseUrl, max: 5 });
  return pool;
}

const toVector = (v: number[]) => `[${v.join(",")}]`;

export async function ensureVectorSchema() {
  const dim = aiConfig.embeddingDim;
  if (!Number.isInteger(dim) || dim <= 0 || dim > 4000) throw new Error(`Invalid AI_EMBEDDING_DIM: ${dim}`);
  await db().query(`
    CREATE EXTENSION IF NOT EXISTS vector;
    CREATE TABLE IF NOT EXISTS ai_chunks (
      "id"          varchar PRIMARY KEY,
      "eventId"     varchar NOT NULL,
      "sourceType"  varchar NOT NULL, -- material | slides | session
      "sourceId"    varchar NOT NULL,
      "chunkIndex"  int NOT NULL,
      "content"     text NOT NULL,
      "contentHash" varchar NOT NULL,
      "embedding"   vector(${dim}) NOT NULL,
      "updatedAt"   timestamptz NOT NULL DEFAULT now()
    );
    -- the first version limited sourceType with a CHECK; the app validates it now
    ALTER TABLE ai_chunks DROP CONSTRAINT IF EXISTS "ai_chunks_sourceType_check";
    CREATE INDEX IF NOT EXISTS ai_chunks_event_idx ON ai_chunks ("eventId", "sourceType", "sourceId");
    CREATE INDEX IF NOT EXISTS ai_chunks_embedding_idx ON ai_chunks USING hnsw ("embedding" vector_cosine_ops);
  `);
}

/** Materials of an event, from the Postgres `materials` table. */
export async function listMaterials(eventId: string): Promise<Material[]> {
  const { rows } = await db().query(
    `SELECT "id", "eventId", "sessionId", "kind", "title", "description", "fileName", "storageKey",
            "contentType", "sizeBytes", "uploaderId", "createdAt", "extractedText"
       FROM materials WHERE "eventId" = $1 ORDER BY "createdAt", "id"`,
    [eventId],
  );
  return rows.map((r) => ({
    ...r,
    sessionId: r.sessionId ?? undefined,
    description: r.description ?? undefined,
    extractedText: r.extractedText ?? undefined,
    createdAt: new Date(r.createdAt).toISOString(),
  }));
}

/** Includes the event, so two events can never overwrite each other's chunks. */
const chunkId = (c: Pick<Chunk, "eventId" | "sourceType" | "sourceId" | "chunkIndex">) =>
  `${c.eventId}:${c.sourceType}:${c.sourceId}:${c.chunkIndex}`;

/** Hashes of the stored chunks of an event, to skip re-embedding unchanged text. */
export async function storedHashes(eventId: string): Promise<Map<string, string>> {
  const { rows } = await db().query(`SELECT "id", "contentHash" FROM ai_chunks WHERE "eventId" = $1`, [eventId]);
  return new Map(rows.map((r) => [r.id as string, r.contentHash as string]));
}

export async function upsertChunks(chunks: (Chunk & { embedding: number[] })[]) {
  for (const c of chunks) {
    await db().query(
      `INSERT INTO ai_chunks ("id", "eventId", "sourceType", "sourceId", "chunkIndex", "content", "contentHash", "embedding")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::vector)
       ON CONFLICT ("id") DO UPDATE SET "content" = EXCLUDED."content", "contentHash" = EXCLUDED."contentHash",
         "embedding" = EXCLUDED."embedding", "updatedAt" = now()`,
      [chunkId(c), c.eventId, c.sourceType, c.sourceId, c.chunkIndex, c.content, c.contentHash, toVector(c.embedding)],
    );
  }
}

/** Removes chunks of the event that are no longer produced (deleted sessions, shorter decks). */
export async function deleteChunksExcept(eventId: string, keepIds: string[]) {
  await db().query(`DELETE FROM ai_chunks WHERE "eventId" = $1 AND NOT ("id" = ANY($2::varchar[]))`, [eventId, keepIds]);
}

/** Nearest chunks of one event by cosine similarity. The event filter is never optional. */
export async function searchChunks(
  eventId: string,
  embedding: number[],
  limit: number,
  filter?: { sourceType?: ChunkSource; sourceId?: string },
): Promise<ChunkHit[]> {
  const { rows } = await db().query(
    `SELECT "eventId", "sourceType", "sourceId", "chunkIndex", "content",
            1 - ("embedding" <=> $2::vector) AS score
       FROM ai_chunks
      WHERE "eventId" = $1
        AND ($3::varchar IS NULL OR "sourceType" = $3)
        AND ($4::varchar IS NULL OR "sourceId" = $4)
      ORDER BY "embedding" <=> $2::vector
      LIMIT $5`,
    [eventId, toVector(embedding), filter?.sourceType ?? null, filter?.sourceId ?? null, limit],
  );
  return rows.map((r) => ({ ...r, score: Number(r.score) }));
}

export { chunkId };
