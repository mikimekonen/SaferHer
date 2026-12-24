# Repository review

## Baseline and scope

The existing project is an npm monorepo with a Next.js web app, NestJS API, shared contracts and translation packages. Prisma targets PostgreSQL/PostGIS; BullMQ uses Redis. Git reported an uncommitted repository on main with no configured remote. All project files were initially untracked.

The following is a source review. Runtime verification requires the checks and services described below.

| Module | Status | Problems | Recommended action | Priority |
|---|---|---|---|---|
| Authentication | Partially working | Email verification required even with a phone | Add phone verification and test session rotation | High |
| Registration | Needs improvement | Email mandatory; name and phone optional; no password confirmation | Add phone-first registration and resumable onboarding | High |
| Profile | Partially working | Basic profile and privacy settings exist; no category workflow | Add optional category fields and progress | High |
| Trusted contacts | Partially working | Ownership checks and invitation verification exist; SMS is sandbox-only | Verify real provider behavior and consent | High |
| SOS | Partially working | State machine and queue exist; live SMS not configured | Validate recovery, delivery receipts and offline behavior | High |
| Safe Journey | Not implemented | Database models exist without journey API or screens | Implement ownership-scoped journey and check-in flows | High |
| Notifications | Partially working | In-app and sandbox adapters exist | Integrate verified providers and test retries | High |
| Support directory | Not implemented | Schema exists without directory API or UI | Add verified-only reads and protected management | Medium |
| Administration | Not implemented | Roles and audit models exist without admin API or UI | Add separate least-privilege admin authentication | Medium |
| Database | Partially working | Migrations and seed exist; connectivity needs verification | Test against isolated PostgreSQL/PostGIS | High |
| Security | Needs improvement | Sandbox was permitted by production configuration | Reject sandbox mode in production and review access controls | High |
| Testing | Partially working | API unit and integration suites exist; browser suite absent | Run checks and add browser coverage | High |
| Subscriptions | Partially working | Schema exists without verified payment integration | Keep essential features free; validate provider before enabling payments | Medium |

## Development sequence

1. Verify local checks and isolated services.
2. Extend authentication and onboarding while preserving existing accounts.
3. Implement journey ownership, check-ins and notification processing.
4. Add verified directory and separately authorized administration.
5. Validate subscription foundations and deployment controls.
6. Run integration and browser tests before launch.

## Deferred features

AI guidance and risk prediction require safety validation, privacy review and evaluation datasets. Evidence storage and media uploads require encrypted storage, access controls, retention and incident response. Wearables and institutional portals require platform partnerships and additional authorization. Direct responder integration requires formal agreements and operational testing. Advanced analytics needs privacy-preserving aggregation. Automated subscriptions require verified payment providers and secure webhooks. Complexity is medium to high. Revisit after MVP validation.

## Launch gates

Obtain local legal review, verified directory records, provider agreements, security testing, backup restoration testing and operational monitoring. Never advertise guaranteed response or delivery.


## Implementation delivered

- Phone-first registration with scoped, expiring, single-use verification codes and password reset. The development provider displays codes only outside production in sandbox mode. A real SMS provider is required for production phone workflows.
- Resumable profile onboarding, optional category details encrypted at rest, and password confirmation.
- Verified-only directory reads and an administrator console with separate short-lived bearer authentication, permission checks, directory review, staff and role management, and audit records.
- Journey creation, contact selection, check-ins, completion and cancellation. A Redis worker marks overdue check-ins and queues opted-in contact notifications with retries.
- Subscription plan and history reads, plus an unconfigured payment gateway interface. Checkout remains unavailable until a provider is integrated and validated.
- Additive migrations 0003 through 0005 and local bootstrap tooling for the first administrator.

## Remaining launch work

Production requires a real SMS provider, provider delivery receipts and reconciliation, verified support records, payment provider agreements and webhook validation, admin MFA, legal and native-language review, retention and recovery operations, and independent security and accessibility testing. Journey location sharing, data export and automatic renewal are not implemented. Operational monitoring needs verification. No production deployment or GitHub push was performed.

## Local administration

Apply migrations and seed the local database first. Set ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_NAME and ADMIN_BOOTSTRAP_PASSWORD temporarily in the environment, then run `npm run admin:bootstrap --workspace=@safeher/api`. The script refuses to run once an administrator exists. Remove the environment variables afterward. Open `/{locale}/admin` to sign in. Administrator tokens are held in page memory and expire after 15 minutes.

## Phone provider

The default DevelopmentPhoneOtpDelivery is blocked in production. Replace the PhoneOtpDelivery provider with an approved SMS implementation before enabling phone registration or recovery. Never return codes from a real provider to clients. The notification sandbox cannot send real SMS. Production configuration rejects NOTIFICATION_MODE=sandbox.

## Database and validation

The migrations are additive. Apply them only to the intended database after reviewing its backup and migration plan. Generate the client and build shared packages before type checking. Use an isolated PostgreSQL/PostGIS and Redis instance for integration tests. Database migrations and provider integrations have not been verified against production services.
