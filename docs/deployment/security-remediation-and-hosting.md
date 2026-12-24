# Security remediation and staging hosting

## Dependency decision

The previous audit reported 4 high and 18 moderate package findings. Prisma 7.10.1 pins `effect@3.20.0` through `@prisma/config` and `mysql2@3.24.4` directly. Targeted overrides select `effect@3.22.1` and `mysql2@3.25.0`, the patched versions for [Effect](https://github.com/advisories/GHSA-7589-6fvf-x4pw) and [mysql2](https://github.com/advisories/GHSA-f763-mv98-7rv9). These overrides exceed Prisma's exact upstream pins and require regression testing whenever Prisma changes. Remove them when a supported Prisma release incorporates the fixes.

The application uses the PostgreSQL adapter. The MySQL driver is present for Prisma tooling and is not used by application queries. The existing images include development tooling, so keep it patched and consider separating runtime and migration images. The Effect finding concerns untrusted input decoded by certain schema templates. Avoid processing untrusted schemas in tooling.

The repaired lockfile audit reports 0 high and 18 moderate findings. The moderate findings stem from Jest tooling and its glob and minimatch dependencies. The underlying advisories cover [glob cancellation](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [glob pattern expansion](https://github.com/advisories/GHSA-qxr8-q827-836c), [minimatch amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4). Avoid untrusted patterns in test tooling. Review upstream compatible releases before changing Jest's dependency majors.

The [security remediation CI run](https://github.com/mikimekonen/SaferHer/actions/runs/51575197238) completed successfully. A clean installation, Prisma generation and validation, five migrations and seed, type checking, lint, 47 unit tests, 7 integration tests, application builds and 4 browser tests passed. The production audit found 0 vulnerabilities. The full audit reported 18 moderate findings and passed the configured high-severity threshold. The local clean install was interrupted after prolonged extraction, so CI provides the clean-install and database verification evidence.

Prisma 8 replaces the client and migration workflow and has differences in nested writes and error handling. This project relies on the Prisma 7 generated client, SQL migrations with PostGIS, and existing error handling. A major upgrade needs a separate migration and disposable database rehearsal. See the [Prisma PostgreSQL upgrade guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql) and [version 7 differences](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7).

## Hosting comparison

These are planning estimates in USD per month, using published DigitalOcean prices checked 24 December 2026. Taxes, extra storage, domain, traffic overages and operator time are additional. Measure latency from the Ethiopia-based team before choosing a region. Confirm data residency and access requirements before using real information.

| Option | Estimated monthly base | Operations and trade-offs |
| --- | --- | --- |
| Docker VM | $48 for 8 GiB / 4 vCPU plus $9.60 weekly image backups | Simplest match for the existing Compose configuration. The team owns OS patching, database backups, restoration and monitoring. Single host is a failure domain. |
| Managed databases | $24 for a 4 GiB / 2 vCPU app VM, from $15 PostgreSQL and $15 Valkey, plus $4.80 weekly VM backups | Roughly $59 before extras. The provider handles database backup infrastructure. Verify extension permissions, TLS, BullMQ commands and connection limits. Single-node plans have limited availability. |

Allow roughly $60–85 per month for a small restricted pilot staging environment, depending on backups and capacity. This is a planning range, not a quote. The managed option requires changing the Compose target guard to explicitly allow the approved managed endpoints and separating migration credentials.

Sources are [Droplet pricing](https://www.digitalocean.com/pricing/droplets), [PostgreSQL pricing](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/), [Valkey pricing](https://docs.digitalocean.com/products/databases/valkey/details/pricing/) and [supported PostgreSQL extensions](https://docs.digitalocean.com/products/databases/postgresql/details/supported-extensions/). Verify availability and current prices in the selected region before purchase.

## Deployment checklist

1. Obtain approval for provider, region, budget, domain and authorized operators. No resources have been purchased.
2. Provision an isolated VM and restricted HTTPS proxy or VPN. Keep database and Redis ports private. Generate independent staging credentials in a secret manager.
3. Follow [staging setup](staging-verification.md). Validate Compose without printing secrets. Run migrations only against the dedicated staging database.
4. Verify health, browser login and API authorization using synthetic accounts. Use a reviewed test delivery adapter for verification links and OTPs. Keep real notifications and payments disabled.
5. Test encrypted backup restoration into a separate database and exercise application rollback. Review logs, retention, access and alerts.
6. Have a human review the dependency findings, privilege model and test results before approving the draft PR or inviting pilot users.
