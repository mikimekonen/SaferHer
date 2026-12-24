# SafeHer Ethiopia delivery report

## A. Existing project

The repository already contained a Next.js web application, NestJS API, shared contracts, translation dictionaries, Prisma schema and migrations, and local infrastructure definitions. Authentication, profiles, contacts, SOS and notifications had partial implementations. Journey, directory and administration models existed without complete user workflows. See [Repository review](repository-review.md) for the module audit and priorities.

## B. Improvements

The existing modular monolith and technology stack were retained. Registration now supports phone-first verification, optional email, password confirmation and resumable onboarding. Production configuration rejects sandbox notifications. Email verification cannot reactivate a suspended account. The API has separate administrator authentication and permission checks.

## C. Functionality

- Phone verification and password reset with expiring, scoped, single-use codes, rate limits and a development-only delivery provider.
- Optional encrypted profile category details and a resumable onboarding screen.
- Owner-scoped journeys, selected verified contacts, check-ins, cancellation and completion, with a Redis worker for missed check-ins.
- Public verified-directory reads and protected directory management.
- Administrator login, staff and role management, permission checks and audit records.
- Subscription plans, history and a payment-provider interface. Live checkout is unavailable until a provider is configured.
- Playwright browser test configuration and public-page tests.

## D. Database

Migrations 0003 through 0005 add profile category data, phone verification and journey contact associations. They are additive and have not been applied to a running database in this environment. Prisma client generation succeeded. PostgreSQL/PostGIS and Redis were unavailable, and Docker was not installed or available on PATH. Database-backed integration tests and seed execution remain unverified.

## E. Dependencies

Installed `@playwright/test` in the web workspace. The existing npm workspace, Prisma, NestJS, Next.js and BullMQ stack was retained. The Jest configuration includes a compatibility transformer for the installed NestJS modules.

## F. Verification

See the verification record below for the latest results. The browser suite covers public pages only. Full authenticated, mobile, tablet and desktop flows still need service-backed testing.

## G. Security

Phone codes are scoped and hashed, tokens are claimed atomically, private journey access is owner-scoped, and administrator permissions are checked on the server. Administrator role assignment is bounded by the actor's permissions. Directory publication requires verification. Admin MFA remains unimplemented, and MFA-enabled accounts are denied access until it is available. Independent security review, abuse testing and recovery exercises remain launch requirements.

## H. Integrations

Local notifications and OTP delivery use development adapters. Real SMS delivery, delivery receipts, payments, and payment webhooks require provider implementation and validation. In-app notifications and background processing require PostgreSQL and Redis. No emergency dispatch or guaranteed monitoring is provided.

## I. Local setup

From the repository root, with Node.js 22+, npm 10+ and Docker Compose installed

```sh
node scripts/init-local-env.cjs
docker compose -f infra/docker-compose.yml up -d
npm install
npm run build:packages
npm run prisma:generate --workspace=@safeher/api
npm run prisma:migrate:deploy --workspace=@safeher/api
npm run prisma:seed --workspace=@safeher/api
npm run dev:api
```

Run `npm run dev:web` in a second terminal. The initializer preserves existing files and generates unique local API secrets. The first administrator can be created using the bootstrap instructions in the repository review.

## J. Environment

Templates are in `.env.example`, `apps/api/.env.example` and `apps/web/.env.example`. Configure the database and Redis URLs, authentication and encryption secrets, application origins and notification mode. Generate unique secrets for each environment. The administrator bootstrap variables should be set temporarily and removed afterward. Never commit populated environment files.

## K. Git

The repository was on `main` with all project files initially untracked and no configured remote. No commit or push was made. Review the initial file set and configure the intended remote before publishing.

## L. Remaining work

Run migrations, seeds and integration tests against isolated services. Complete real SMS and email delivery validation, admin MFA, payment provider integration, account export and retention operations, and operational monitoring. Validate translations with native speakers and test authenticated workflows, accessibility and recovery. Dedicated account deactivation, administrator system settings and health monitoring, profile photos, journey location sharing and automated renewal remain unimplemented.

## M. Production readiness

The application requires service-backed verification, provider agreements, independent security and accessibility reviews, legal review of Ethiopian data protection obligations, tested backups and incident procedures before public launch. No production deployment was performed.

## Deferred features

| Feature | Value | Requirements and dependencies | Privacy and security risks | Complexity | Conditions to begin |
|---|---|---|---|---|---|
| AI guidance | Accessible guidance | Evaluated models and human review | Unsafe advice and sensitive inputs | High | Validate safety and consent |
| Evidence vault | Secure personal storage | Encrypted object storage and recovery | Exposure and retention | High | Independent security review |
| Media uploads | Optional supporting records | Scanning, secure storage and quotas | Sensitive media and metadata | High | Vault and deletion controls validated |
| Wearables | Convenient check-ins | Device APIs and platform access | Unintended disclosure | High | Device permissions tested |
| Institutional portals | Organization coordination | Separate tenancy and permissions | Unauthorized access | High | Governance and isolation verified |
| Risk prediction | Potential planning support | Representative data and evaluation | Bias and location exposure | High | Evidence of benefit and privacy review |
| Responder integration | Formal coordination | Agreements and operational testing | False expectations and disclosure | High | Partners verify workflows |
| Advanced analytics | Product measurement | Aggregation and access controls | Reidentification | Medium | Privacy-preserving metrics validated |
| Subscription automation | Reduced billing work | Verified provider and signed webhooks | Fraud and payment data exposure | High | Provider and refund processes validated |

## Verification record

| Command | Result |
|---|---|
| `npm run prisma:generate --workspace=@safeher/api` | Passed |
| `npm run prisma:validate --workspace=@safeher/api` | Passed |
| `npm run build:packages` | Passed |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm run test --workspace=@safeher/api -- --runInBand` | Passed, 11 suites and 33 tests |
| `npm run build` | Passed for API and web. Web rebuilt successfully after moving the directory to the public layout |
| `npm run test:e2e --workspace=@safeher/web` | Passed, 4 public-page tests in installed Chrome at mobile, tablet and desktop widths |
| `npm run test:integration --workspace=@safeher/api` | Not run against services. Requires isolated PostgreSQL/PostGIS and Redis |

Initial runs exposed a BullMQ scheduler API mismatch, Jest ESM compatibility and caching issues, a slow Argon2 test timeout, web lint findings and missing Playwright browser binaries. These were corrected or accommodated by the final checks. The browser suite uses the built web application by default. Run the web build first. On Windows, an installed Chrome at the standard location is detected automatically. Otherwise install the Playwright Chromium browser with `npx playwright install chromium` or set `PLAYWRIGHT_CHROME_PATH` to a compatible executable.

For integration tests, configure isolated `DATABASE_URL` and `REDIS_URL` values, apply migrations and seed that test database, then set `SAFEHER_TEST_DATABASE=1`. The integration configuration rejects production mode. Never point it at a production database.
