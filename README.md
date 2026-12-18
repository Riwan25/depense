# Fullstack Turbo Kit

A production-ready [Turborepo](https://turbo.build/repo) monorepo starter with full-stack applications and shared packages.

## What's Inside?

### Apps

- **backend** — [Hono](https://hono.dev/) API server with [Better Auth](https://better-auth.com/), [Prisma](https://www.prisma.io/), and [Socket.IO](https://socket.io/)
- **frontend** — [Vite](https://vitejs.dev/) + [React](https://react.dev/) application
- **admin** — Vite + React admin application (real-time logs via WebSockets)

### Packages

- **@repo/utils** — Shared utility functions, Zod schemas, and Socket.IO types
- **@repo/typescript-config** — TypeScript configurations
- **@repo/ui** — Shared UI components and design system

All packages and apps are written in [TypeScript](https://www.typescriptlang.org/).

## Architecture

```mermaid
flowchart LR
  subgraph clients["Browser clients"]
    FE[frontend<br/>Vite + React]
    AD[admin<br/>Vite + React]
  end

  subgraph api["backend"]
    HONO[Hono REST /api]
    AUTH[Better Auth]
    SIO[Socket.IO]
  end

  DB[(PostgreSQL)]

  FE -->|HTTP + cookies| HONO
  FE -->|auth| AUTH
  AD -->|HTTP + cookies| HONO
  AD -->|auth| AUTH
  AD -->|WebSocket| SIO

  HONO --> DB
  AUTH --> DB
  SIO --> AUTH
```

| Connection                 | Protocol              | Purpose                           |
| -------------------------- | --------------------- | --------------------------------- |
| frontend / admin → backend | HTTP (`/api/*`)       | REST API, health checks           |
| frontend / admin → backend | HTTP (Better Auth)    | Sign-in, sessions, cookies        |
| admin → backend            | WebSocket (Socket.IO) | Real-time admin rooms (e.g. logs) |
| backend → PostgreSQL       | Prisma                | Persistence                       |

In development, apps run separately via Turbo (`pnpm run dev`). The backend listens on `BACKEND_PORT` (default `3000`); frontend and admin use Vite dev servers. Socket.IO shares the backend HTTP server and allows CORS from `FRONTEND_URL` and `ADMIN_URL`.

For a full local stack in containers, see [docker-compose.yml](./docker-compose.yml) (Postgres + all three apps).

## Getting Started

Install dependencies:

```bash
pnpm install
```

Check that your environment variables are set up correctly:

```bash
pnpm run env:validate
```

Migrate the database:

```bash
pnpm run prisma:migrate
```

Generate the Prisma client:

```bash
pnpm run prisma:generate
```

Run all apps in development mode:

```bash
pnpm run dev
```

Default URLs in development:

| App      | URL                   |
| -------- | --------------------- |
| Backend  | http://localhost:3000 |
| Frontend | http://localhost:5173 |
| Admin    | http://localhost:5174 |

## Environment variables

Configuration is managed with [Varlock](https://varlock.dev/). Schemas are the source of truth; run `pnpm run env:generate` after changing them to refresh TypeScript types.

| File                                                     | Scope                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [.env.shared](./.env.shared)                             | Ports, `APP_ENV`, and public URLs (`BACKEND_URL`, `FRONTEND_URL`, `ADMIN_URL`) |
| [apps/backend/.env.schema](./apps/backend/.env.schema)   | `DATABASE_URL`, `BETTER_AUTH_SECRET`                                           |
| [apps/frontend/.env.schema](./apps/frontend/.env.schema) | Imports shared schema only                                                     |
| [apps/admin/.env.schema](./apps/admin/.env.schema)       | Imports shared schema only                                                     |

## First admin user

After the database is migrated and the backend can connect, create the first admin account:

```bash
pnpm --filter backend run add-admin -- "Admin User" admin@example.com your-secure-password
```

The script signs up the user via Better Auth, sets `role` to `admin`, and marks the email as verified. If the email already exists, it exits without changes.

Requires the same env as the backend (`DATABASE_URL`, `BETTER_AUTH_SECRET`, etc.). Run `pnpm run env:validate` from the repo root first if unsure.

## Deployment

Deployments use GitHub Actions ([deploy.yml](./.github/workflows/deploy.yml)), Docker Hub (`<user>/depense-<app>`), and [Dokploy](https://dokploy.com/). Images are built from each app’s `Dockerfile` at the monorepo root.

| Trigger                                      | What happens                                                                                                                                          |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Push to `main` (or manual workflow dispatch) | CI → build `admin`, `backend`, `frontend` with `APP_ENV=staging` → push `:staging` and `:<sha>` → Dokploy staging deploy of all apps                  |
| Tag `vX.Y.Z`                                 | CI → build only the apps listed in the tag with `APP_ENV=production` → push `:X.Y.Z`, `:prod` and `:latest` → Dokploy production deploy of those apps |

All apps are deployed in a single step once every image is built, so they never run mismatched versions. Set the backend runtime env (database, secrets, URLs) in Dokploy.

Configure GitHub secrets: `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `DOKPLOY_DOMAIN`, `DOKPLOY_API_KEY`, `DOKPLOY_STAGING_{ADMIN,BACKEND,FRONTEND}_APP_ID` and `DOKPLOY_PROD_{ADMIN,BACKEND,FRONTEND}_APP_ID`.

### Version

The version lives only in git tags (no release commit, the `version` of the `package.json` files is not used). It is passed to the Docker build as `APP_VERSION` and written to `version.json` in each image: `X.Y.Z` in production, the short commit SHA on staging, `dev` locally. The backend serves it on `GET /api/version`, the frontend and admin nginx serve `/version.json`, and the admin dashboard shows the version of all three apps.

### Releasing to production

```bash
pnpm run release
```

Asks for the semver bump and the apps to redeploy (pre-selected: the apps changed since the last release), then pushes an annotated tag whose message contains `apps: frontend,backend`. For a hotfix, branch from the current production tag, commit, push the branch, run `pnpm run release` from it, then merge it into `main`.
