# SafeHer Ethiopia

See the [delivery report](docs/architecture/delivery-report.md) for implementation status, verification results and launch requirements.

Privacy-first digital safety coordination and support directory platform designed for adult women (18+) in Ethiopia, starting in Addis Ababa.

> **Important Scope Notice:** SafeHer coordinates personal safety check-ins, trusted-contact alerts, and verified local support information. SafeHer does **not** guarantee physical rescue, police dispatch, medical treatment, or direct emergency-service integration.

## Monorepo Architecture

- `apps/web` — Next.js App Router web application (English, Amharic, Afaan Oromo)
- `apps/api` — NestJS modular monolith REST API + Swagger/OpenAPI + BullMQ workers
- `apps/mobile` — Reserved for Stage 2 React Native (Android & iOS) application
- `packages/shared` — Shared domain enums, SOS state machine, validation helpers, API response contracts
- `packages/i18n` — Multilingual translation dictionaries (`en`, `am`, `om`) and human-review manifest
- `infra/` — Docker Compose definitions for PostgreSQL 16 + PostGIS 3.4, Redis 7, and Mailpit
- `docs/` — Architecture blueprint, security documentation, and operational guides

## Local Development Prerequisites

- Node.js 22.22.3 or newer in the 22.x line, or 24.15.0 or newer in the 24.x line, and npm 10+
- Docker Desktop (recommended for PostgreSQL + PostGIS + Redis + Mailpit)

## Quick Start

1. Initialize missing local environment files and generate unique API secrets:
   ```sh
   node scripts/init-local-env.cjs
   ```
   Existing files are left unchanged. Review the local database settings before starting services.
2. Start local database, PostGIS, Redis, and Mailpit:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```
3. Install dependencies and build shared packages:
   ```bash
   npm install
   npm run build:packages
   ```
4. Generate Prisma client, apply migrations, and seed baseline data:
   ```bash
   npm run prisma:generate --workspace=@safeher/api
   npm run prisma:migrate:deploy --workspace=@safeher/api
   npm run prisma:seed --workspace=@safeher/api
   ```
5. Start development servers:
   ```bash
   npm run dev:api
   # In a second terminal
   npm run dev:web
   ```
