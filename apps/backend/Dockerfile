FROM node:24-slim AS base
WORKDIR /app
# Node/Vite+ need a system CA bundle in Docker so the workspace build can initialize HTTPS clients.
# Also, we need curl to be able to add cron calling the backend inside the container.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN corepack enable

# ---
FROM base AS prepare
COPY . .
# Prune the monorepo for the backend app
RUN pnpm dlx turbo prune backend --docker

# ---
FROM base AS dev-deps
# Install full dependencies (needed for prisma generate)
COPY --from=prepare /app/out/json/ .
RUN pnpm install --frozen-lockfile

# ---
FROM base AS builder
# Copy dependencies (including dev deps for Prisma)
COPY --from=dev-deps /app/ ./
# Copy source files
COPY --from=prepare /app/out/full/ .
# Ensure shared env schema is available for varlock imports
COPY .env.shared ./.env.shared

# Generate Prisma client
RUN pnpm run prisma:generate
# Build shared workspace package needed by backend at runtime
RUN pnpm run build --filter=backend

# ---
FROM base AS prod-deps
# Install production dependencies for runtime
COPY --from=prepare /app/out/json/ .
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

# ---
FROM base AS runner
# Don't run production as root
RUN groupadd --system --gid 1001 group && useradd --system --uid 1001 --gid group user
RUN mkdir -p /home/user/.config && chown -R user:group /home/user
ENV HOME=/home/user
USER user

WORKDIR /app

# Copy application sources (pruned)
COPY --from=builder --chown=user:group /app/apps /app/apps
COPY --from=builder --chown=user:group /app/packages /app/packages
COPY --from=builder --chown=user:group /app/package.json /app/pnpm-workspace.yaml /app/turbo.json /app/
COPY --from=builder --chown=user:group /app/.env.shared /app/.env.shared

# Copy production dependencies
COPY --from=prod-deps --chown=user:group /app/node_modules /app/node_modules
COPY --from=prod-deps --chown=user:group /app/pnpm-lock.yaml /app/

# Last step so a new version keeps the cached layers above.
# Read from the working directory of `pnpm --filter=backend run start` by src/routes/version.ts.
ARG APP_VERSION=dev
RUN echo "{\"version\":\"$APP_VERSION\"}" > /app/apps/backend/version.json

CMD ["pnpm", "--filter=backend", "run", "start"]
