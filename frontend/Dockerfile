# syntax=docker/dockerfile:1
# ---- deps: exact versions from the lockfile ----
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- build: standalone Next.js output ----
FROM node:24-slim AS build
WORKDIR /app
# Rewrites (/api/* -> FastAPI) are resolved at build time.
ARG BACKEND_URL=http://backend:8010
ENV BACKEND_URL=$BACKEND_URL NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- runtime: only the standalone server, non-root ----
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin aegis
COPY --from=build --chown=root:root /app/.next/standalone ./
COPY --from=build --chown=root:root /app/.next/static ./.next/static
COPY --from=build --chown=root:root /app/public ./public
# App files stay read-only for the app user; only the cache directory is writable.
RUN mkdir -p .next/cache && chown 10001:10001 .next/cache
USER 10001
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
