# Production image for the web app (Next.js standalone). Build from the repo root:
#   docker build -f apps/frontend/Dockerfile -t hacktel-frontend .
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/frontend/package.json apps/frontend/
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @hacktel/frontend -w @hacktel/shared
COPY packages/shared packages/shared
COPY apps/frontend apps/frontend
RUN npm run build -w @hacktel/frontend

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    BACKEND_URL=http://backend:4000
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/frontend/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/frontend/.next/static ./apps/frontend/.next/static
COPY --from=build --chown=node:node /app/apps/frontend/public ./apps/frontend/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/e/tech-forward/info >/dev/null || exit 1
CMD ["node", "apps/frontend/server.js"]
