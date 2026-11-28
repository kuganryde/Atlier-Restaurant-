# syntax=docker/dockerfile:1

# Production image. Dependencies are installed from bun.lock with --frozen-lockfile, the same
# command CI runs, so the image ships exactly the versions that were tested. (The previous
# `npm install` ignored bun.lock and resolved fresh versions from package.json ranges at build time.)

# Bun is pinned so a new Bun release cannot change lockfile handling under us. Keep it in step
# with bun-version in .github/workflows (written literally so Dependabot can bump it).
FROM oven/bun:1.4.4-slim AS bun

# --- build: full dependency set (incl. dev tools) to produce dist/ ---
FROM node:22-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
# Fails the build if package.json and bun.lock disagree, instead of silently re-resolving.
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

# --- deps: production dependencies only, from the same lockfile ---
# Dev tooling (TypeScript's native compiler, type packages) never reaches the runtime image, which
# keeps it smaller and removes code the image scanner would otherwise have to clear.
FROM node:22-slim AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# --- runtime ---
FROM node:22-slim
# Pick up Debian security fixes published since the base image was built, then drop the package
# manager caches. npm, npx and corepack are removed: nothing runs them at runtime, and the npm
# bundle carries its own dependency tree (with its own advisories) that the app never uses.
RUN apt-get update --error-on=any \
  && apt-get upgrade -y --no-install-recommends \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
ENV NODE_ENV=production
# Copy only what the server needs, owned by root and read-only to the app user. Only data/ is writable.
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json server.ts ./
COPY server ./server
COPY src/shared ./src/shared
RUN useradd -r -u 10001 app && mkdir -p /app/data && chown app /app/data
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/tsx", "server.ts"]
