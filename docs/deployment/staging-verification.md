# Controlled staging

Staging uses the existing NestJS and Next.js applications, PostgreSQL 16 with PostGIS 3.4, and Redis 7. It is intended for synthetic accounts only. No hosted environment has been provisioned by this configuration.

## Local or private host setup

1. Install Docker Engine with Compose and sufficient disk space. Use an isolated host and a dedicated DNS name. Keep the host and Docker management interface restricted to authorized operators.
2. Copy `infra/staging.env.example` and `infra/staging-api.env.example` to a protected directory outside the repository. Replace every placeholder. Generate independent random hexadecimal database and Redis passwords and JWT secrets, and independent 32-byte base64 encryption and blind-index keys. Match the passwords in the connection URLs to the Compose values. Set the same HTTPS origin in both files. Restrict file permissions to the operator.
3. Run `docker compose --env-file /path/to/staging.env -f infra/docker-compose.staging.yml config --quiet` to validate without printing secrets. Use the same arguments with `build` and then `up -d`. The migration service applies existing migrations to the dedicated staging database. Inspect `ps` and migration exit status before testing. Do not point these variables at a shared database.
4. Configure an authenticated HTTPS reverse proxy on the host for the staging hostname. Route `/api/` to `127.0.0.1:4000` and other paths to `127.0.0.1:3000`. Restrict access by VPN or an identity-aware proxy. Configure TLS certificate renewal and prevent bypass of the proxy. Only the loopback application ports are published. PostgreSQL and Redis have no published ports.
5. Verify `/api/v1/health/ready` returns healthy through the proxy, then test the web application and API using synthetic data. Run the integration suite only against a separately provisioned disposable test database and Redis. The integration suite is not a staging smoke test and can modify records.

## Hosting

A private VM with Docker Compose is the simplest initial option for this architecture. A managed container platform is also possible if it supports a persistent API process, private networking, separate migration jobs, and the required PostGIS extension on PostgreSQL. Redis must support the BullMQ connection requirements. Verify extension availability and worker support with the provider before purchasing hosting. No provider or hosting account has been selected.

## Safety and limitations

The API runs with the production Node runtime and explicit `APP_ENV=staging`. Startup requires HTTPS origins, secure cookies, disabled Swagger and sandbox providers. Phone OTP delivery is unavailable in the production runtime. Email links remain in an in-memory sandbox outbox without an operator interface. Both need a separately reviewed test adapter before end-to-end verification on staging. Never enable development OTP disclosure on an internet-accessible host. Sandbox delivery statuses are simulations and cannot establish real delivery. Payments remain simulated. Do not add live provider credentials.

Use separate staging database, Redis, volumes and secrets. Restrict database and Redis access to the private network. The Compose database account is an initialization owner. Provision a least-privilege runtime role and separate migration credentials before any shared deployment. Set up monitoring, resource limits, secret rotation, retention and access reviews before inviting pilot users. The frontend's public API URL is baked into the image, so rebuild it when the hostname changes.

## Backup and recovery

Schedule encrypted PostgreSQL backups outside the application host, with restricted access and retention. Use the provider's point-in-time recovery where available. Restore a backup into an isolated database and verify migration history, row counts and spatial queries before directing any application to it. Never restore over a live database without an approved recovery plan. Store encryption keys separately in a secret manager and test their recovery alongside the database.

Review each migration for reversibility and take a verified backup before deployment. Prefer a forward fix for application rollback. Roll back the application to the previous image only after checking schema compatibility. A database rollback may require restoration to a separate instance and an explicit decision about data loss. Redis queue state may be lost or replayed after recovery. Verify idempotency and reconcile pending jobs before resuming workers. Keep configuration and deployment versions in the secret manager and deployment records, excluding secrets from Git.

## Verification evidence

The initial GitHub CI run started PostgreSQL 16.4 with the PostGIS image and Redis 7.4.12, applied migrations and seeded the isolated database. Integration tests failed during Jest module loading because of a Swagger ESM binding conflict. The transformer has been updated and additional infrastructure checks added. A successful run of the updated workflow is required to verify application integration. The local machine has no Docker or database clients available. The staging images and HTTPS proxy have not been verified on a host.

The [updated CI run](https://github.com/mikimekonen/SaferHer/actions/runs/51563005146) passed migrations, seed, type checking, lint, 47 unit tests, 5 integration tests, builds and 4 browser tests. The [latest CI run](https://github.com/mikimekonen/SaferHer/actions/runs/51564721826) passed the same checks with 7 integration tests, including journey check-in, overdue handling, completion and admin permissions. Both audit steps failed on remaining high severity findings.

The infrastructure test verifies a PostGIS spatial transaction and Redis connectivity and expiration. Journey creation currently accepts text labels, so application-level journey coordinate storage and arrival detection still need verification and implementation where required. The overdue test does not exercise delivery to a verified contact. Browser tests cover public pages and responsive layouts. A full browser-to-API staging walkthrough remains outstanding.

The dependency audit is recorded in [dependency-advisories.md](dependency-advisories.md). CI audit steps fail on high severity findings until remediation is available. Configure the reverse proxy to redact query strings and cookies from access logs because verification links contain tokens.

BullMQ requires Redis to retain queue keys, so the staging configuration uses `noeviction`. Monitor memory and failed jobs. See the [BullMQ deployment guidance](https://docs.bullmq.io/guide/going-to-production) and [Docker Compose deployment guidance](https://docs.docker.com/compose/how-tos/production/).
