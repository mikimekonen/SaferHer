# Dependency advisory review

Audit captured after `npm audit fix --ignore-scripts` without force. npm reported 18 moderate and 4 high package findings, with no critical findings. Counts include dependent packages.

| Package | Installed versions | Severity | Relationship | Scope | Suggested fix |
| --- | --- | --- | --- | --- | --- |
| @jest/core | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| @jest/expect | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| @jest/globals | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| @jest/reporters | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| @jest/transform | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| @prisma/config | 7.10.1 | high | Transitive | Runtime or mixed | prisma 8.0.1 (breaking) |
| babel-jest | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| babel-plugin-istanbul | 8.0.2 | moderate | Transitive | Development | Compatible fix reported |
| effect | 3.20.0 | high | Transitive | Runtime or mixed | prisma 8.0.1 (breaking) |
| glob | 13.0.7, 10.5.0 | moderate | Transitive | Development | Compatible fix reported |
| jest | 30.5.2 | moderate | Direct | Development | Compatible fix reported |
| jest-circus | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-cli | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-config | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-resolve-dependencies | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-runner | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-runtime | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| jest-snapshot | 30.5.2 | moderate | Transitive | Development | Compatible fix reported |
| minimatch | 10.2.6, 9.0.9 | moderate | Transitive | Development | Compatible fix reported |
| mysql2 | 3.24.4 | high | Transitive | Runtime or mixed | prisma 8.0.1 (breaking) |
| prisma | 7.10.1 | high | Direct | Runtime or mixed | prisma 8.0.1 (breaking) |
| test-exclude | 7.0.2 | moderate | Transitive | Development | Compatible fix reported |

## Advisory details

- effect — [Effect: ReDoS in Schema.TemplateLiteral compiled regex](https://github.com/advisories/GHSA-7589-6fvf-x4pw).
- glob — [Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
- glob — [Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern`](https://github.com/advisories/GHSA-qxr8-q827-836c).
- minimatch — [minimatch has potential denial of service via globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).
- minimatch — [minimatch: minimatch.escape() output matches more or less than the literal input](https://github.com/advisories/GHSA-c859-jr93-m5j4).
- mysql2 — [mysql2: SQL injection under the server's NO_BACKSLASH_ESCAPES SQL mode](https://github.com/advisories/GHSA-f763-mv98-7rv9).

Prisma CLI uses the affected MySQL driver as tooling. SafeHer uses PostgreSQL and does not connect to MySQL. The Effect finding concerns schema regex compilation in Prisma tooling. Avoid processing untrusted schemas and patterns. Check upstream compatible patches before upgrading Prisma and regenerating the client. Jest and glob findings concern test tooling. Review installed paths and runtime reachability before accepting risk.
