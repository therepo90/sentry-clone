# syntax=docker/dockerfile:1
# Image for Caprover (captain-definition) or docker compose --profile docker-app.
# One process: API + app (web/dist) + landing page (landing/dist) + queue workers.
# Postgres, CouchDB and the mail service are external.

# ---------- build: front-ends (Svelte app, Astro landing) + API ----------
FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY web/package.json web/
COPY landing/package.json landing/
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts ./scripts
COPY client ./client
COPY web ./web
COPY landing ./landing
RUN npm run build

# ---------- runtime ----------
FROM node:26-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY web/package.json web/
COPY landing/package.json landing/
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi \
 && rm -rf /root/.npm /tmp/*
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/landing/dist ./landing/dist

USER node
EXPOSE 3000
# No HEALTHCHECK on purpose: /health is 503 while Postgres/CouchDB are down and restarting the
# container would not fix that; the app retries on its own (startup retries, pg-boss job retries).
CMD ["node", "dist/src/index.js"]
