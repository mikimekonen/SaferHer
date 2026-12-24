# SafeHer Ethiopia — Local Development & Deployment Guide

## 1. Local Workstation Setup

### Prerequisites
- Node.js `22.x` (`node -v`) and npm `10.x` (`npm -v`)
- Git (`git --version`)
- Docker Desktop (recommended for PostgreSQL 16 + PostGIS 3.4, Redis 7, and Mailpit)

### Step-by-Step Local Boot

1. **Copy environment templates:**
   - `.env.example` -> `.env`
   - `apps/api/.env.example` -> `apps/api/.env`
   - `apps/web/.env.example` -> `apps/web/.env.local`
2. **Start infrastructure dependencies:**
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```
3. **Install dependencies and build shared packages:**
   ```bash
   npm install
   npm run build:packages
   ```
4. **Generate Prisma client, run migrations, and seed fictional demo baseline:**
   ```bash
   npm run prisma:generate --workspace=@safeher/api
   npm run prisma:migrate:deploy --workspace=@safeher/api
   npm run prisma:seed --workspace=@safeher/api
   ```
5. **Run unit tests and start apps:**
   ```bash
   npm test
   npm run dev
   ```
   - Web app: `http://localhost:3000`
   - API Swagger docs (dev only): `http://localhost:4000/api/docs`
   - Mailpit inbox (sandbox emails): `http://localhost:8025`

## 2. Production Deployment Checklist (Pre-Launch Gate)

- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and `ENABLE_SWAGGER=false`.
- Generate unique 64+ character cryptographic secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_JWT_ACCESS_SECRET`, `DATA_ENCRYPTION_KEY_V1`, and `BLIND_INDEX_HMAC_KEY`.
- Restrict database role permissions on `audit_logs` to `INSERT, SELECT` only.
- Configure TLS 1.3 termination, HSTS, strict `ALLOWED_ORIGINS`, and reverse proxy rate limiting (`infra/nginx/`).
- Complete Proclamation No. 1321/2024 legal review, human translation review (`packages/i18n/locales/manifest.json`), telecom/SMS aggregator agreements, and penetration testing before onboarding real users.
