import pg from "pg";

const pools = new Map<string, pg.Pool>();

/**
 * Shared PostgreSQL connection pool per connection string, reused by PostgresStore
 * and the AI vector store so the backend stays within one pool budget.
 */
export function getPgPool(connectionString = process.env.DATABASE_URL ?? ""): pg.Pool {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required when using PostgreSQL");
  }
  let pool = pools.get(connectionString);
  if (!pool) {
    pool = new pg.Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 10),
    });
    pools.set(connectionString, pool);
  }
  return pool;
}

/** Closes all shared pools (used by tests or graceful shutdown). */
export async function closePgPools() {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(all.map((p) => p.end()));
}
