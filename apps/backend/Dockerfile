# Production image for the API. Build from the repo root:
#   docker build -f apps/backend/Dockerfile -t hacktel-backend .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/frontend/package.json apps/frontend/
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @hacktel/backend -w @hacktel/shared
COPY packages/shared packages/shared
COPY apps/backend apps/backend
RUN npm run build -w @hacktel/backend

# Runtime dependencies that cannot be bundled (sharp and its native libvips for musl).
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/frontend/package.json apps/frontend/
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev -w @hacktel/backend

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    API_PORT=4000 \
    DATA_DIR=/data \
    SEED_FILES_DIR=/app/seed-files \
    SEED_SQL_PATH=/app/db/init/02_seed.sql \
    SLIDES_DIR=/app/public
WORKDIR /app
# tsup bundles everything into dist/ except sharp, which comes from node_modules.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/apps/backend/dist ./dist
# Demo gallery photos & NO PHOTO sticker markers, copied into the data volume on first start
# (db/README.md); photos are also the source of local:<folder> photo imports (#89).
# Session PDF slides are read by the AI assistant (ai/slides.ts). SQL seed is used by demo reset.
COPY db/seed/files/photos ./seed-files/photos
COPY db/seed/files/photo-markers ./seed-files/photo-markers
COPY db/seed/files/materials ./seed-files/materials
COPY apps/frontend/public/slides ./public/slides
COPY db/init/02_seed.sql ./db/init/02_seed.sql
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 4000
VOLUME ["/data"]
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/index.js"]
