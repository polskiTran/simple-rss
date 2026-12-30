# One image, one process: the Hono API, the built React client, and SQLite on a
# mounted volume. Published for linux/amd64; see docs/DEPLOYMENT.md.
#
# syntax=docker/dockerfile:1

ARG NODE_VERSION=26.15.1

# ---------------------------------------------------------------------------
# Dependencies. Separated so a source-only change reuses the install layer.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app

# No C toolchain: every native dependency ships a prebuilt binary for this
# platform, and pnpm-workspace.yaml keeps better-sqlite3 from compiling anyway.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Node 26 no longer bundles Corepack; install the exact packageManager pinned in package.json.
RUN npm install -g "$(node -p "require('./package.json').packageManager")"
# pnpm patches are part of the install input: the lockfile pins their hashes.
COPY patches ./patches
RUN pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
# Build. Produces dist/client (Vite) and dist/server (tsc).
# ---------------------------------------------------------------------------
FROM deps AS build
WORKDIR /app

COPY tsconfig.json tsconfig.server.json vite.config.ts ./
COPY src ./src
RUN pnpm build

# Drops dev dependencies from the tree that ships.
RUN pnpm prune --prod

# ---------------------------------------------------------------------------
# Runtime. No compiler, no package manager, no sources.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    DATA_DIR=/app/data \
    CLIENT_DIR=/app/dist/client \
    PORT=8080

# The volume mounts here. `node` owns it for hosts that mount nothing or mount
# something it can already write; a platform volume mounts over this with its
# own ownership, and such a host has to run the container as a uid that can
# write to it — see docs/DEPLOYMENT.md.
RUN mkdir -p /app/data && chown -R node:node /app

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json

USER node
EXPOSE 8080
VOLUME ["/app/data"]

# No init shim: the server installs its own SIGTERM handler and is PID 1 on
# purpose, so the platform's stop signal reaches it directly.
CMD ["node", "dist/server/main.js"]
