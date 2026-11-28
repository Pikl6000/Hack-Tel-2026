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

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    API_PORT=4000 \
    DATA_DIR=/data
WORKDIR /app
# tsup bundles all dependencies into dist/, so no node_modules are needed.
COPY --from=build /app/apps/backend/dist ./dist
# Demo photos for the local photo import (local:ev-techforward-2027, #89)
COPY db/seed/files/photos ./db/seed/files/photos
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 4000
VOLUME ["/data"]
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/index.js"]
