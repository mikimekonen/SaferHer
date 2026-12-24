# Pre-push audit

## Publication target

The owner selected [mikimekonen/SaferHer](https://github.com/mikimekonen/SaferHer) and explicitly approved public visibility. GitHub reported an empty repository with default branch `main`. The local repository had no commits or remote. It is now connected as `origin`.

## Findings and changes

- Reviewed the proposed source, configuration, migrations, documentation and test files. Local environment files, generated output, credentials and database backups are excluded by Git and Docker ignore rules.
- Replaced fixed example encryption and authentication keys with placeholders. The local initializer generates unique keys without replacing existing files.
- Corrected the Prisma CLI declaration to match the Prisma 7 client and schema. Reconciled the lockfile and verified client generation.
- Removed individual names from the architecture blueprint for public release. Added a Docker build-context exclusion file.
- Updated CI to use isolated database services for integration tests and run browser tests after building.
- Added a heuristic credential and email scanner. Its findings require review. It cannot prove that a repository contains no sensitive data.

## Verification

Prisma validation and client generation succeeded. TypeScript, lint, the API unit suite, production builds and public-page browser tests were run locally. The unit suite contained 33 tests and the browser suite contained 4 tests. See the delivery report for the coverage limitations.

PostgreSQL/PostGIS and Redis were unavailable on the configured local ports, and Docker was not on PATH. Database-backed integration tests and migration execution remain unverified locally. The owner explicitly approved publishing the development source with this limitation documented. Use the isolated services in `infra/docker-compose.test.yml` and the instructions in the delivery report to finish verification.

## Security limitations

The production dependency audit reported three high-severity entries associated with Prisma configuration tooling and its `effect` dependency, and no critical entries. Review the latest Prisma release and advisory before deployment. A forced major upgrade or incompatible CLI downgrade was avoided. The full development dependency audit also reported advisories in test/build tooling. The project is not approved for production use.

Live SMS, payment integrations, administrator MFA, data export, operational retention and independent security review remain outstanding. Development adapters must stay disabled in production. No real user records or production credentials are required for local testing.
