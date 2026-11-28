# Database (PostgreSQL)

Schema design and rules: [docs/DATABASE.md](../docs/DATABASE.md), source schema: [docs/schema.dbml](../docs/schema.dbml).

| Path | What |
|---|---|
| `init/01_schema.sql` | Tables, enums, constraints (incl. the room double-booking exclusion) and indexes. Hand-written from `docs/schema.dbml`; keep the two in sync. |
| `init/02_seed.sql` | TECH FORWARD demo data. **Generated**, do not edit by hand. |
| `seed/generate-seed-sql.ts` | Generates `02_seed.sql` and the placeholder floor plans from `apps/backend/src/data/seed.ts` (same data as `MockStore`). |
| `seed/floorplans/*.svg` | Placeholder floor plans (1200 × 800 px) matching the room shapes in the seed, until the real plans arrive. |

## Run

`npm run docker:dev` (or `docker:dev:detached`) also starts `postgres` on `localhost:5433`
(host port 5433, so it does not clash with a locally installed PostgreSQL on 5432; inside the Docker network it is `postgres:5432`)
(db / user / password: `hacktel` / `hacktel` / `hacktel`, dev only). On the **first** start of an
empty volume, Postgres runs `init/*.sql` in order: schema, then seed.

- Connect: `docker compose exec postgres psql -U hacktel -d hacktel`
- Start again from scratch (re-runs init + seed): `npm run docker:reset-data`, then `npm run docker:dev:detached`.
- After changing `seed.ts` or the generator: `npm run db:seed-sql`, then reset as above.

The backend does not use Postgres yet (`DATA_PROVIDER=mock`). The next step is a `PostgresStore`
implementing `DataAdapter` with `pg`.

## Conventions

- Column names are camelCase and **quoted** (`"eventId"`), identical to the Zod schemas, so rows map 1:1 to API types. Write `SELECT "eventId" FROM sessions`, not `eventid`.
- `timestamptz` columns come back from `pg` as `Date`; convert to ISO strings in the store.
