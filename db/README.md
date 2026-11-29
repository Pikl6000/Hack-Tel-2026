# Database (PostgreSQL)

Schema design and rules: [docs/DATABASE.md](../docs/DATABASE.md), source schema: [docs/schema.dbml](../docs/schema.dbml).

| Path | What |
|---|---|
| `init/01_schema.sql` | Tables, enums, constraints (incl. the room double-booking exclusion) and indexes. Hand-written from `docs/schema.dbml`; keep the two in sync. |
| `init/02_seed.sql` | TECH FORWARD demo data: floors and map on real plans, a photo gallery (incl. 4 flagged photos in the review queue), 1 presentation and ~300 generated feedback ratings. **Generated**, do not edit by hand. |
| `seed/generate-seed-sql.ts` | Generates `02_seed.sql` from `apps/backend/src/data/seed.ts` (same data as `MockStore`) plus the demo-only data below. |
| `seed/files/` | Demo files referenced by `storageKey` / `planImageUrl` (copy into the backend file volume when the file store is built). Licences: [`seed/files/ATTRIBUTION.md`](seed/files/ATTRIBUTION.md). |
| `seed/files/floorplans/ntk-<level>.svg` | Floor plans 1-4 (open-access plans of the National Technical Library, Prague), 1200 × 1200 px; room polygons and POIs in the seed are pixels of these images. |
| `seed/files/photos/<eventId>/*.jpg` | Gallery: 10 CC0 conference photos (published) and 4 team photos with the "NO PHOTO" sticker (flagged). |
| `seed/files/photo-markers/<eventId>/*.jpg` | Reference image of the "NO PHOTO" sticker, as the organizer uploads it for the classifier (`photo_markers`). |
| `seed/files/materials/<eventId>/*.pptx` | Demo presentation (`mat-2.pptx`) referenced by `materials.storageKey`. |
| `seed/materials-text.json` | Slide text of that presentation, pre-filled into `materials.extractedText` so the AI chat can answer and summarize right away (summaries are generated in the chat, never stored). |

## Run

`npm run docker:dev` (or `docker:dev:detached`) also starts `postgres` on `127.0.0.1:5433` (host port 5433, bound to localhost only, so it does not clash with a local PostgreSQL and is not reachable from the network)
(db / user / password: `hacktel` / `hacktel` / `hacktel`, dev only). On the **first** start of an
empty volume, Postgres runs `init/*.sql` in order: schema, then seed.

- Connect: `docker compose exec postgres psql -U hacktel -d hacktel`
- Start again from scratch (re-runs init + seed): `npm run docker:reset-data`, then `npm run docker:dev:detached`.
- After changing `seed.ts` or the generator: `npm run db:seed-sql`, then reset as above.

Docker stacks (`docker-compose.yml` and `docker-compose.prod.yml`) use PostgreSQL by default (`DATA_PROVIDER=postgres`, implemented in `PostgresStore` with `pg`). Native `npm run dev` still defaults to `DATA_PROVIDER=mock` unless `DATA_PROVIDER=postgres` and `DATABASE_URL` are set.

## Conventions

- Column names are camelCase and **quoted** (`"eventId"`), identical to the Zod schemas, so rows map 1:1 to API types. Write `SELECT "eventId" FROM sessions`, not `eventid`.
- `timestamptz` columns come back from `pg` as `Date`; convert to ISO strings in the store.
- `numeric` columns (e.g. `photos.markerConfidence`) come back from `pg` as **strings**; convert with `Number()`.
