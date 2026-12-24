# SafeHer Ethiopia — Technical Planning & Architecture Blueprint

> **Document Status:** Stage 0 Architecture & Planning Gate (Pre-Implementation Review)
> **Target Audience:** Founding engineering and product teams
> **Scope:** Stage 1 Full-Stack Web Platform (Next.js + NestJS + PostgreSQL/PostGIS + Redis) designed for seamless Stage 2 React Native Mobile reuse.

---

## Executive Architectural Summary & Key Recommendations

Before writing application code, we must resolve several architectural tensions inherent to a safety-critical platform operating in Ethiopia:

1. **Privacy vs. Spatial Indexing:** Storing raw user movement trails in plain PostGIS columns creates catastrophic insider-threat and breach exposure. We isolate PostGIS spatial indexing to **public/verified support directory entries** and transient geofence checks, while encrypting sensitive user coordinates and contact PII at the application layer (AES-256-GCM envelope encryption) and automatically purging granular journey location checkpoints on a short TTL.
2. **Prisma ORM vs. PostGIS:** Prisma does not natively type PostGIS `geography(Point, 4326)` columns or `ST_DWithin` operators. Rather than abandoning Prisma or dropping spatial capabilities, we pair Prisma with a centralized, strictly parameterized `SpatialQueryService` and tracked raw-SQL migrations for `CREATE EXTENSION postgis` and `GiST` indexes.
3. **Web vs. Mobile Authentication Reuse:** Next.js web browsers require `HttpOnly; Secure; SameSite=Lax` cookies to mitigate XSS token theft, whereas React Native requires Keychain/Keystore-backed Bearer tokens. NestJS will support **both transports from day one** via explicit client-platform negotiation, backed by **Argon2id** password hashing and rotating hashed refresh tokens with reuse detection.
4. **SOS Reliability & Anti-Abuse:** Clicking "SOS" must never falsely report "Delivered." We enforce a strict state machine separating **User Intent** (`CREATED`), **Queueing** (`QUEUED`), **Transport Hand-off** (`SUBMITTED` / `PROVIDER_ACCEPTED`), and **Verified Outcome** (`DELIVERED` / `FAILED`), coupled with client-generated UUID idempotency keys and verified opt-in trusted contacts to prevent alert-spamming harassment.
5. **Coercive-Control & Physical Safety UX:** In real safety scenarios, a third party may inspect a user's screen or lock-screen notifications. The dashboard will include a **Quick Exit** button (`location.replace()` to a neutral site) and neutral notification previews by default.

---

## 1. System Architecture Diagram

SafeHer Ethiopia uses a **Modular Monolith** backend with decoupled asynchronous workers and provider adapters. Stage 2 mobile apps will connect to the exact same versioned REST API and notification pipeline.

```mermaid
flowchart TB
    subgraph Clients["Client Layer (Stage 1 Web + Stage 2 Mobile)"]
        Web["Next.js 15 Web App\n(App Router, Tailwind, next-intl,\nIndexedDB Offline SOS Queue)"]
        Mobile["Stage 2: React Native App\n(Android & iOS, SecureStore,\nNative Background Location & Push)"]
    end

    subgraph Edge["Edge & Transport Security"]
        Proxy["Reverse Proxy / TLS 1.3\n(HSTS, Security Headers,\nRequest ID, Edge Rate Limit)"]
    end

    subgraph Backend["NestJS Modular Monolith (apps/api)"]
        direction TB
        Guards["Cross-Cutting Pipeline\n(Auth Guard, RBAC Permission Guard,\nValidationPipe, Throttler, Pino Redacted Logger)"]
        Modules["Domain Modules\nAuth | Users | Privacy & Consent | Contacts\nSOS | Journeys & Check-ins | Directory\nNotifications | Subscriptions | Admin | Health"]
        Crypto["Security Core\n(AES-256-GCM Envelope Crypto,\nHMAC-SHA256 Blind Indexing,\nImmutable AuditService)"]
        Spatial["SpatialQueryService\n(Parameterized PostGIS Queries)"]
    end

    subgraph Workers["Async Processing (BullMQ + Redis)"]
        Redis["Redis 7\n(BullMQ Queues, Rate-Limit Counters,\nShort-Lived Caches)"]
        Worker["NestJS Worker Process\n(SOS Dispatch, Retry Backoff,\nMissed Check-in Sweeper, PII Retention Purge)"]
    end

    subgraph Data["Persistence & Storage"]
        PG["PostgreSQL 16 + PostGIS 3.4\n(Normalized Schema, GiST Spatial Indexes,\nEncrypted Sensitive Columns)"]
        S3["S3-Compatible Object Storage\n(Org Logos, Future Encrypted Evidence Vault,\nEncrypted DB Backups)"]
    end

    subgraph Adapters["External Provider Adapters (Interfaces)"]
        NotifAdapters["Notification Adapters\n[Sandbox Adapter (Stage 1)] | [SMTP/Email]\n[ET SMS Aggregator (Future)] | [FCM/APNs (Stage 2)]"]
        PayAdapters["Payment Adapters\n[Sandbox Billing (Stage 1)]\n[Chapa / Telebirr (Future)]"]
    end

    Web -->|"HTTPS + HttpOnly Cookies"| Proxy
    Mobile -.->|"HTTPS + Bearer JWT (Stage 2)"| Proxy
    Proxy --> Guards
    Guards --> Modules
    Modules --> Crypto
    Modules --> Spatial
    Modules --> PG
    Spatial --> PG
    Modules --> Redis
    Redis --> Worker
    Worker --> PG
    Worker --> NotifAdapters
    Modules --> PayAdapters
    Modules --> S3
    PG -.->|"Automated Encrypted Backups"| S3
```

---

## 2. Frontend Folder Structure (`apps/web`)

Built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**, **Lucide icons**, and **`next-intl`** (sharing translation catalogs from `packages/i18n`).

```text
apps/web/
├── next.config.ts                      # Security headers, API proxy/rewrites, image domains
├── package.json
├── tsconfig.json
├── components.json                     # shadcn/ui configuration
├── middleware.ts                       # Locale routing (am/om/en), auth cookie presence check, CSP nonce
└── src/
    ├── app/
    │   ├── [locale]/
    │   │   ├── layout.tsx              # Root locale layout, Noto Sans + Noto Sans Ethiopic fonts, Theme/Toast
    │   │   ├── error.tsx               # Safe error boundary (no stack trace exposure)
    │   │   ├── not-found.tsx
    │   │   ├── (public)/               # Public marketing & informational routes
    │   │   │   ├── layout.tsx          # Public navbar, language switcher, footer with clear safety disclaimer
    │   │   │   ├── page.tsx            # Homepage (What SafeHer can and cannot do)
    │   │   │   ├── about/page.tsx
    │   │   │   ├── how-it-works/page.tsx
    │   │   │   ├── features/page.tsx
    │   │   │   ├── privacy-security/page.tsx
    │   │   │   ├── languages/page.tsx
    │   │   │   ├── pricing/page.tsx    # Free, ETB 100/mo, ETB 500/6mo, ETB 1,000/yr
    │   │   │   ├── faq/page.tsx
    │   │   │   └── contact/page.tsx
    │   │   ├── (auth)/                 # Authentication routes
    │   │   │   ├── login/page.tsx
    │   │   │   ├── register/page.tsx   # Explicit age 18+ & granular consent capture
    │   │   │   ├── verify-email/page.tsx
    │   │   │   ├── forgot-password/page.tsx
    │   │   │   └── reset-password/page.tsx
    │   │   ├── (app)/                  # Authenticated end-user workspace
    │   │   │   ├── layout.tsx          # Sidebar/mobile bottom nav + Quick Exit button + SOS launcher
    │   │   │   ├── dashboard/page.tsx  # Active journey banner, SOS quick panel, recent check-ins
    │   │   │   ├── sos/page.tsx        # Hold-to-trigger SOS, recipient selection, delivery ledger, offline queue
    │   │   │   ├── contacts/page.tsx   # Trusted contacts CRUD, verification status, permissions
    │   │   │   ├── journeys/
    │   │   │   │   ├── page.tsx        # Create/list Safe Journeys
    │   │   │   │   └── [id]/page.tsx   # Active journey timer, check-in button, permission-based location share
    │   │   │   ├── directory/page.tsx  # Search & filter Addis Ababa support directory (Verified badge)
    │   │   │   ├── notifications/page.tsx
    │   │   │   └── settings/
    │   │   │       ├── profile/page.tsx
    │   │   │       ├── privacy/page.tsx      # Consent toggles, data export, account deletion
    │   │   │       └── subscription/page.tsx # Plan status & sandbox upgrade flow
    │   │   └── (admin)/                # Isolated administration workspace (RBAC-gated)
    │   │       ├── layout.tsx          # Admin navigation, short idle-timeout banner, role badge
    │   │       └── admin/
    │   │           ├── page.tsx              # Aggregated operational metrics (no private user PII)
    │   │           ├── directory/page.tsx    # Add, edit, verify, suspend support orgs
    │   │           ├── users/page.tsx        # Support-scoped user metadata only
    │   │           ├── admins/page.tsx       # Super Admin: create/suspend staff accounts
    │   │           ├── roles/page.tsx        # Super Admin: role & permission matrix management
    │   │           ├── audit-logs/page.tsx   # Immutable administrative audit log viewer
    │   │           └── settings/page.tsx     # Platform configuration & feature toggles
    ├── components/
    │   ├── ui/                         # shadcn/ui primitives (Button, Card, Dialog, Alert, Badge, Table...)
    │   ├── common/                     # QuickExitButton, LanguageSwitcher, StatusPill, EmptyState, ErrorState
    │   ├── sos/                        # HoldToSosButton, SosConfirmGraceDialog, DeliveryTimeline, OfflineQueueBanner
    │   ├── contacts/                   # ContactCard, ContactFormModal, VerificationBadge
    │   ├── journeys/                   # JourneyComposer, CheckinCountdown, LocationPermissionToggle
    │   ├── directory/                  # OrganizationCard, VerificationStatusBadge, AddisSubcityFilter
    │   └── admin/                      # RbacGuardWrapper, AuditDiffDrawer, OrgVerificationModal
    ├── hooks/                          # useAuth, useNetworkStatus, useGeolocationConsent, useOfflineSosQueue
    ├── lib/
    │   ├── api/                        # Typed fetch client (auto-refresh on 401, CSRF header, error normalization)
    │   ├── offline/                    # IndexedDB offline SOS queue & dedup sync manager
    │   ├── i18n/                       # next-intl request config & navigation helpers
    │   └── validation/                 # Shared Zod client form schemas (mirrors backend DTO constraints)
    └── styles/
        └── globals.css                 # Tailwind v4/v3 tokens, SafeHer brand palette, accessible focus rings
```

---

## 3. Backend Folder Structure (`apps/api`)

Built with **NestJS**, **TypeScript**, **Prisma ORM**, **PostgreSQL + PostGIS**, **BullMQ (Redis)**, and **Swagger/OpenAPI**.

```text
apps/api/
├── Dockerfile
├── nest-cli.json
├── package.json
├── tsconfig.json
├── prisma/
│   ├── schema.prisma                   # Normalized relational schema + PostGIS Unsupported types
│   ├── migrations/                     # Tracked SQL migrations (includes PostGIS extension & GiST indexes)
│   └── seed.ts                         # Realistic fictional test data + default roles/permissions + plans
├── src/
│   ├── main.ts                         # Helmet, CORS, global ValidationPipe, cookie-parser, Swagger setup
│   ├── app.module.ts                   # Root module assembling config, Prisma, Redis/BullMQ, Throttler, domain modules
│   ├── common/
│   │   ├── config/                     # Zod-validated environment schema (fail-fast on missing secrets)
│   │   ├── crypto/                     # EncryptionService (AES-256-GCM + key_version + HMAC-SHA256 blind index)
│   │   ├── spatial/                    # SpatialQueryService (strictly parameterized PostGIS $queryRaw queries)
│   │   ├── audit/                      # AuditLogService (immutable append-only event writer)
│   │   ├── decorators/                 # @CurrentPrincipal(), @RequirePermissions(), @Public(), @AllowAdminOnly()
│   │   ├── guards/                     # JwtAuthGuard, UserOnlyGuard, AdminPermissionGuard, ThrottlerBehindProxyGuard
│   │   ├── filters/                    # GlobalExceptionFilter (sanitized errors, never leaks stack/SQL/secrets)
│   │   ├── interceptors/               # ResponseEnvelopeInterceptor, LoggingRedactionInterceptor, IdempotencyInterceptor
│   │   └── dto/                        # Shared pagination & query DTOs
│   ├── prisma/
│   │   ├── prisma.module.ts
│   │   └── prisma.service.ts
│   ├── modules/
│   │   ├── auth/                       # Register, Login, Refresh rotation, Logout, Verify Email, Reset Password, Admin MFA
│   │   ├── users/                      # User profile, preferences, account settings, soft/hard deletion orchestration
│   │   ├── privacy/                    # Granular consents, privacy settings, data export generator, retention controls
│   │   ├── contacts/                   # Trusted contacts CRUD, OTP/link verification, opt-out handling
│   │   ├── sos/                        # SOS state machine, recipient snapshot, idempotency, cancel/resolve, ledger
│   │   ├── journeys/                   # Journey lifecycle, PostGIS destination check, permission-scoped location snapshots
│   │   ├── checkins/                   # Scheduled check-in confirmations, missed check-in detection & escalation
│   │   ├── notifications/              # Reusable notification engine, user preferences, adapter registry (Sandbox/Email/SMS)
│   │   ├── directory/                  # Support organizations/services CRUD, PostGIS proximity filter, verification flow
│   │   ├── subscriptions/              # Plans catalog, user subscriptions, sandbox payment checkout & webhooks
│   │   ├── admin/                      # Staff management, RBAC roles/permissions, operational aggregates, audit log queries
│   │   └── health/                     # Liveness & readiness probes (DB, PostGIS, Redis connectivity checks)
│   └── workers/
│       ├── workers.module.ts
│       ├── sos-dispatch.processor.ts   # Dispatches queued SOS recipients, records attempts & transitions
│       ├── notification.processor.ts   # Generic notification retries with exponential backoff
│       ├── checkin-sweeper.processor.ts# Cron/delayed job detecting overdue check-ins & escalating alerts
│       └── retention.processor.ts      # Scheduled purge of expired journey locations & stale auth tokens
└── test/
    ├── unit/                           # Pure domain logic (SOS state transitions, crypto, RBAC, check-in rules)
    ├── integration/                    # Supertest + real PostgreSQL/PostGIS/Redis (IDOR, auth, SOS failure, RBAC)
    └── factories/                      # Deterministic fictional test fixtures
```

---

## 4. Database ERD

The schema covers all 23 evaluated core entities plus 7 technically essential normalization/security tables (`user_sessions`, `auth_tokens`, `role_permissions`, `administrator_roles`, `sos_state_events`, `subscription_plans`, `data_export_requests`).

```mermaid
erDiagram
    users ||--o| user_profiles : "has"
    users ||--o| privacy_settings : "configures"
    users ||--o{ user_sessions : "maintains"
    users ||--o{ auth_tokens : "issues"
    users ||--o{ user_consents : "grants"
    users ||--o{ data_export_requests : "requests"
    users ||--o{ trusted_contacts : "designates"
    users ||--o{ sos_alerts : "triggers"
    users ||--o{ journeys : "creates"
    users ||--o{ notifications : "receives"
    users ||--o{ notification_preferences : "sets"
    users ||--o{ subscriptions : "holds"
    users ||--o{ payment_transactions : "initiates"

    trusted_contacts ||--o{ contact_verifications : "verifies"
    trusted_contacts ||--o{ alert_recipients : "notified_as"

    sos_alerts ||--o{ sos_state_events : "records"
    sos_alerts ||--o{ alert_recipients : "targets"
    alert_recipients ||--o{ alert_delivery_attempts : "tracks"

    journeys ||--o{ journey_checkins : "schedules"
    journeys ||--o{ journey_locations : "snapshots"
    journeys ||--o| sos_alerts : "escalates_to"

    support_organizations ||--o{ support_services : "offers"
    support_organizations ||--o{ organization_verifications : "undergoes"

    subscription_plans ||--o{ subscriptions : "defines"
    subscriptions ||--o{ payment_transactions : "billed_by"

    administrators ||--o{ administrator_roles : "assigned"
    roles ||--o{ administrator_roles : "held_by"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "included_in"
    administrators ||--o{ organization_verifications : "performs"
    administrators ||--o{ audit_logs : "logged_in"

    users {
        uuid id PK
        string email_encrypted
        string email_blind_index UK
        string phone_encrypted
        string phone_blind_index UK
        string password_hash
        boolean is_email_verified
        boolean is_phone_verified
        boolean is_adult_confirmed
        string account_status
        string preferred_locale
        timestamptz deleted_at
        timestamptz created_at
    }

    user_profiles {
        uuid id PK
        uuid user_id FK
        string display_name_encrypted
        string city
        string sub_city
        string emergency_note_encrypted
        int key_version
        timestamptz updated_at
    }

    user_sessions {
        uuid id PK
        uuid user_id FK
        string refresh_token_hash UK
        uuid token_family_id
        string client_platform
        string user_agent_hash
        string ip_prefix
        boolean is_revoked
        timestamptz expires_at
        timestamptz created_at
    }

    auth_tokens {
        uuid id PK
        uuid user_id FK
        string purpose
        string token_hash UK
        timestamptz expires_at
        timestamptz consumed_at
    }

    trusted_contacts {
        uuid id PK
        uuid user_id FK
        string name_encrypted
        string relationship
        string phone_encrypted
        string phone_blind_index
        string email_encrypted
        string email_blind_index
        string preferred_channel
        string verification_status
        boolean can_receive_sos
        boolean can_receive_journey
        boolean opted_out
        int priority_order
        int key_version
        timestamptz created_at
    }

    contact_verifications {
        uuid id PK
        uuid contact_id FK
        string channel
        string code_hash
        string status
        int attempt_count
        timestamptz expires_at
        timestamptz verified_at
    }

    sos_alerts {
        uuid id PK
        uuid user_id FK
        uuid client_alert_uuid UK
        uuid journey_id FK
        string source
        string current_status
        string trigger_mode
        string location_encrypted
        int accuracy_meters
        int key_version
        string user_note_encrypted
        timestamptz triggered_at
        timestamptz cancelled_at
        timestamptz resolved_at
    }

    sos_state_events {
        uuid id PK
        uuid alert_id FK
        string from_status
        string to_status
        string reason
        jsonb metadata
        timestamptz created_at
    }

    alert_recipients {
        uuid id PK
        uuid alert_id FK
        uuid trusted_contact_id FK
        string recipient_label_snapshot
        string channel
        string delivery_status
        int attempt_count
        timestamptz last_attempt_at
        timestamptz delivered_at
    }

    alert_delivery_attempts {
        uuid id PK
        uuid alert_recipient_id FK
        int attempt_number
        string provider_name
        string provider_message_id
        string status
        string failure_code
        string failure_reason
        timestamptz attempted_at
        timestamptz provider_ack_at
    }

    journeys {
        uuid id PK
        uuid user_id FK
        string title
        string destination_label_encrypted
        geography destination_point
        int arrival_radius_meters
        string status
        boolean share_location_enabled
        int checkin_interval_minutes
        timestamptz started_at
        timestamptz expected_arrival_at
        timestamptz next_checkin_due_at
        timestamptz ended_at
    }

    journey_checkins {
        uuid id PK
        uuid journey_id FK
        string status
        timestamptz scheduled_at
        timestamptz responded_at
        timestamptz escalated_at
        string note_encrypted
    }

    journey_locations {
        uuid id PK
        uuid journey_id FK
        string coordinates_encrypted
        int accuracy_meters
        int key_version
        timestamptz captured_at
        timestamptz purge_after_at
    }

    support_organizations {
        uuid id PK
        string name_en
        string name_am
        string name_om
        string category
        string description_en
        string description_am
        string description_om
        string city
        string sub_city
        string address_text
        geography location
        string phone_numbers
        string email
        string website
        string languages_supported
        string operating_hours
        string verification_status
        timestamptz last_verified_at
        boolean is_active
    }

    support_services {
        uuid id PK
        uuid organization_id FK
        string service_type
        string title_en
        string title_am
        string title_om
        boolean is_free
        boolean requires_appointment
    }

    organization_verifications {
        uuid id PK
        uuid organization_id FK
        uuid administrator_id FK
        string previous_status
        string new_status
        string verification_notes
        string evidence_reference
        timestamptz verified_at
    }

    notifications {
        uuid id PK
        uuid user_id FK
        string category
        string channel
        string status
        string title_key
        string body_key
        jsonb template_params
        string provider_name
        string failure_reason
        timestamptz read_at
        timestamptz created_at
    }

    notification_preferences {
        uuid id PK
        uuid user_id FK
        string category
        boolean in_app_enabled
        boolean email_enabled
        boolean sms_enabled
        boolean push_enabled
        boolean neutral_preview_only
    }

    user_consents {
        uuid id PK
        uuid user_id FK
        string consent_type
        string policy_version
        boolean granted
        string ip_prefix
        timestamptz granted_at
        timestamptz revoked_at
    }

    privacy_settings {
        uuid id PK
        uuid user_id FK
        boolean allow_location_in_sos
        boolean allow_location_in_journey
        boolean discreet_mode_enabled
        int location_retention_hours
        timestamptz updated_at
    }

    data_export_requests {
        uuid id PK
        uuid user_id FK
        string status
        string object_key
        timestamptz expires_at
        timestamptz created_at
    }

    subscription_plans {
        uuid id PK
        string code UK
        string name_en
        int price_etb
        int duration_days
        jsonb feature_limits
        boolean is_active
    }

    subscriptions {
        uuid id PK
        uuid user_id FK
        uuid plan_id FK
        string status
        string provider
        string provider_subscription_ref
        timestamptz current_period_start
        timestamptz current_period_end
    }

    payment_transactions {
        uuid id PK
        uuid user_id FK
        uuid subscription_id FK
        string idempotency_key UK
        string provider
        string provider_tx_ref
        int amount_etb
        string currency
        string status
        timestamptz created_at
    }

    administrators {
        uuid id PK
        string email UK
        string full_name
        string password_hash
        string mfa_secret_encrypted
        boolean mfa_enabled
        string status
        timestamptz last_login_at
        timestamptz created_at
    }

    roles {
        uuid id PK
        string code UK
        string description
        boolean is_system_role
    }

    permissions {
        uuid id PK
        string code UK
        string module
        string description
    }

    administrator_roles {
        uuid administrator_id PK
        uuid role_id PK
    }

    role_permissions {
        uuid role_id PK
        uuid permission_id PK
    }

    audit_logs {
        uuid id PK
        string actor_type
        uuid actor_id
        string action
        string target_type
        uuid target_id
        jsonb metadata_redacted
        string ip_prefix
        string request_id
        timestamptz created_at
    }
```

---

## 5. Database Entity Relationships & Constraints

### Key Architectural & Privacy Controls in the Schema
1. **Application-Layer Encryption + Blind Indexing:**
   - Fields containing PII or sensitive safety context (`users.email_encrypted`, `users.phone_encrypted`, `trusted_contacts.*_encrypted`, `sos_alerts.location_encrypted`, `journey_locations.coordinates_encrypted`) use **AES-256-GCM** with per-record IV + authentication tag + `key_version` integer for zero-downtime key rotation.
   - Lookup, uniqueness, and cross-account anti-abuse rate-limiting on email or phone use **HMAC-SHA256 blind indexes** (`*_blind_index`, computed using server secret `BLIND_INDEX_HMAC_KEY` on canonical lowercased email or E.164 `+251...` phone).
2. **PostGIS Spatial Columns & Indexes:**
   - `support_organizations.location`: `geography(Point, 4326)` with a **GiST index** (`CREATE INDEX idx_support_orgs_location_gist ON support_organizations USING GIST (location);`) for accurate kilometer-radius proximity queries (`ST_DWithin`) across Addis Ababa sub-cities.
   - `journeys.destination_point`: `geography(Point, 4326)` (nullable, only populated when user selects a map destination rather than free-text only) used transiently for arrival detection and purged/nullified upon user deletion.
3. **Unique & Integrity Constraints:**
   - `users`: `UNIQUE(email_blind_index)`, `UNIQUE(phone_blind_index)` (both nullable individually, with SQL `CHECK` enforcing `email_blind_index IS NOT NULL OR phone_blind_index IS NOT NULL`).
   - `trusted_contacts`: `UNIQUE(user_id, phone_blind_index)` and `UNIQUE(user_id, email_blind_index)` where non-null, preventing duplicate entries per user while allowing separate users to trust the same contact.
   - `sos_alerts`: `UNIQUE(user_id, client_alert_uuid)` guaranteeing strict **idempotency** when offline queues replay alerts after flaky connectivity.
   - `alert_recipients`: `UNIQUE(alert_id, trusted_contact_id)`.
   - `user_consents`: Composite index `(user_id, consent_type, granted_at DESC)` to reconstruct an exact legal consent timeline per Proclamation No. 1321/2024.
   - `audit_logs`: Append-only table; application DB role holds `INSERT` + `SELECT` only (no `UPDATE` or `DELETE` privileges granted on `audit_logs` in production).
4. **Data Retention & Erasure Strategy:**
   - `journey_locations.purge_after_at`: Automatically set to `captured_at + privacy_settings.location_retention_hours` (default **24 hours**, max **72 hours**). A recurring BullMQ worker deletes expired rows.
   - **Account Deletion:** Deletes/crypto-shreds user PII (`user_profiles`, `trusted_contacts`, `journey_locations`, `user_sessions`, `auth_tokens`), anonymizes financial `payment_transactions` (retaining tax/ledger integrity without personal identifiers), and appends an anonymized `USER_ACCOUNT_DELETED` event to `audit_logs`.

---

## 6. API Endpoint Specification (`/api/v1`)

### Standard Conventions
- **Base Prefix:** `/api/v1`
- **Response Envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "meta": { "page": 1, "limit": 20, "total": 42 },
    "requestId": "req_01J..."
  }
  ```
- **Error Envelope:**
  ```json
  {
    "success": false,
    "error": {
      "code": "SOS_DUPLICATE_IDEMPOTENCY_KEY",
      "message": "Alert already recorded.",
      "details": []
    },
    "requestId": "req_01J..."
  }
  ```
- **Swagger/OpenAPI:** Auto-generated via `@nestjs/swagger` at `/api/docs` (enabled in dev/staging; disabled or protected in production).

### Endpoint Catalog by Module

| Module | Method & Path | Auth / Permission | Purpose |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /health/live` | Public | Process liveness check |
| | `GET /health/ready` | Public (internal/LB) | Verifies PostgreSQL, PostGIS, Redis readiness |
| **Auth** | `POST /auth/register` | Public | Register adult (18+) user + initial mandatory consents |
| | `POST /auth/login` | Public | Issue access + rotating refresh tokens (Web cookie or Mobile JSON) |
| | `POST /auth/refresh` | Refresh Cookie / Token | Rotate refresh token; revokes entire family on token reuse |
| | `POST /auth/logout` | User Auth | Revoke current session and clear cookies |
| | `POST /auth/logout-all` | User Auth | Revoke all active sessions for the user |
| | `POST /auth/verify-email` | Public (signed token) | Confirm email verification token |
| | `POST /auth/resend-verification` | Public (rate-limited) | Re-issue verification token (uniform anti-enumeration response) |
| | `POST /auth/forgot-password` | Public (rate-limited) | Trigger reset token (uniform anti-enumeration response) |
| | `POST /auth/reset-password` | Public (signed token) | Update password (Argon2id) and revoke all existing sessions |
| **Admin Auth** | `POST /admin/auth/login` | Public (Admin portal) | Staff login + MFA challenge if enabled |
| | `POST /admin/auth/mfa/verify` | Admin MFA Partial Token | Complete TOTP verification for admin session |
| | `POST /admin/auth/logout` | Admin Auth | Revoke admin session |
| **Users** | `GET /users/me` | User Auth | Get current user account & profile |
| | `PATCH /users/me/profile` | User Auth | Update display name, city, sub-city, preferred locale |
| | `PATCH /users/me/password` | User Auth | Change password (requires current password) |
| | `DELETE /users/me` | User Auth (re-auth pwd) | Permanently delete account & trigger erasure workflow |
| **Privacy** | `GET /privacy/settings` | User Auth | Fetch privacy preferences & retention window |
| | `PATCH /privacy/settings` | User Auth | Update location sharing, discreet mode, retention TTL |
| | `GET /privacy/consents` | User Auth | List granted/revoked consent history |
| | `POST /privacy/consents` | User Auth | Record or revoke granular consent (`LOCATION_SHARING`, etc.) |
| | `POST /privacy/export` | User Auth | Request machine-readable personal data export (Proclamation 1321/2024) |
| | `GET /privacy/export/:id` | User Auth (owner) | Check export status / download temporary export payload |
| **Contacts** | `GET /contacts` | User Auth | List user's trusted contacts |
| | `POST /contacts` | User Auth | Add trusted contact (triggers verification challenge if enabled) |
| | `PATCH /contacts/:id` | User Auth (owner) | Edit contact name, channel preference, alert permissions |
| | `DELETE /contacts/:id` | User Auth (owner) | Remove trusted contact |
| | `POST /contacts/:id/send-verification` | User Auth (owner) | Send OTP/verification link to contact |
| | `POST /contacts/verify-public` | Public (signed token) | Contact confirms opt-in OR opts out (`STOP`) |
| **SOS** | `POST /sos` | User Auth (`Idempotency-Key`) | Create/replay SOS alert (`clientAlertUuid`, optional location, recipient IDs) |
| | `POST /sos/:id/confirm` | User Auth (owner) | Confirm alert immediately during brief grace window |
| | `POST /sos/:id/cancel` | User Auth (owner) | Cancel pre-dispatch or send "Safe / False Alarm" update post-dispatch |
| | `POST /sos/:id/resolve` | User Auth (owner) | Mark incident resolved |
| | `GET /sos` | User Auth | Paginated alert history for current user |
| | `GET /sos/:id` | User Auth (owner) | Full alert state timeline, per-recipient delivery attempts & failure reasons |
| **Journeys** | `POST /journeys` | User Auth | Create and optionally start a Safe Journey |
| | `GET /journeys` | User Auth | List active & past journeys |
| | `GET /journeys/:id` | User Auth (owner) | Journey details + scheduled check-ins |
| | `POST /journeys/:id/start` | User Auth (owner) | Start planned journey & schedule BullMQ check-in timers |
| | `POST /journeys/:id/location` | User Auth (owner) | Submit explicit permission-gated location snapshot (`allowLocationInJourney`) |
| | `POST /journeys/:id/end` | User Auth (owner) | Safely complete journey & cancel pending check-in escalations |
| **Check-ins** | `POST /checkins/:id/confirm` | User Auth (owner) | Confirm user is safe for scheduled check-in |
| | `GET /journeys/:id/checkins` | User Auth (owner) | View check-in status ledger |
| **Notifications** | `GET /notifications` | User Auth | Paginated in-app notifications |
| | `PATCH /notifications/:id/read` | User Auth (owner) | Mark single notification read |
| | `POST /notifications/read-all` | User Auth | Mark all notifications read |
| | `GET /notifications/preferences` | User Auth | Get channel & neutral-preview preferences |
| | `PATCH /notifications/preferences` | User Auth | Update per-category channel settings |
| **Support** | `GET /support/organizations` | Public / User Auth | Filter by `category`, `subCity`, `language`, `verifiedOnly`, `lat/lng/radiusKm` |
| | `GET /support/organizations/:id` | Public / User Auth | View organization details, verified status, services, hours |
| **Subscriptions** | `GET /subscriptions/plans` | Public | List Free, ETB 100/mo, ETB 500/6mo, ETB 1,000/yr plans |
| | `GET /subscriptions/me` | User Auth | Current user subscription status |
| | `POST /subscriptions/checkout` | User Auth (`Idempotency-Key`) | Initiate sandbox subscription checkout |
| | `POST /subscriptions/webhooks/:provider` | Provider Signed HMAC | Process payment confirmation (Sandbox / future Chapa/Telebirr) |
| **Admin** | `GET /admin/analytics/overview` | `analytics:read_aggregated` | Aggregated platform KPIs (k-anonymity >= 5 bucket protection) |
| | `POST /admin/directory/organizations` | `directory:write` | Create support organization & services |
| | `PATCH /admin/directory/organizations/:id` | `directory:write` | Update organization details |
| | `POST /admin/directory/organizations/:id/verify` | `directory:verify` | Mark verified/unverified with evidence note & audit log |
| | `POST /admin/directory/organizations/:id/suspend` | `directory:suspend` | Suspend inaccurate/unsafe directory entry |
| | `GET /admin/users` | `support:read_user_meta` | View non-private user metadata (status, tier, verified flags — NO SOS/locations/contacts) |
| | `PATCH /admin/users/:id/status` | `support:manage_account` | Suspend/unsuspend abusive account (mandatory audit reason) |
| | `GET /admin/staff` | `admin:manage_staff` | Super Admin: list administrators |
| | `POST /admin/staff` | `admin:manage_staff` | Super Admin: create administrator & assign roles |
| | `PATCH /admin/staff/:id/roles` | `admin:manage_roles` | Super Admin: update administrator role assignments |
| | `GET /admin/roles` & `POST /admin/roles` | `admin:manage_roles` | Super Admin: manage roles & granular permission bindings |
| | `GET /admin/audit-logs` | `audit:read` | Query immutable redacted audit trail |

---

## 7. Authentication Architecture

### Core Security Design
- **Password Hashing:** `Argon2id` (`memoryCost: 65536` KiB, `timeCost: 3`, `parallelism: 1`) via Node `argon2`. Password verification performs constant-time dummy verification on unknown identifiers to block timing-based account enumeration.
- **Session Model:**
  - **Access Token:** Short-lived JWT (**10 minutes** for Users; **10 minutes** token TTL + **15 minutes** max idle for Admins) signed with `JWT_ACCESS_SECRET` (or `ADMIN_JWT_ACCESS_SECRET`), carrying `{ sub, principalType: 'USER' | 'ADMIN', sid, ver }`.
  - **Refresh Token:** Cryptographically random 64-byte opaque token, stored **only as SHA-256 hash** in `user_sessions` alongside `token_family_id`. Every `/auth/refresh` call rotates the refresh token and invalidates the previous one. **Reuse detection:** if an already-rotated refresh token is presented again, the entire `token_family_id` is immediately revoked and an audit alert is logged.
- **Dual Client Transport (Web + Future React Native):**
  - **Web Mode (`X-Client-Platform: web`):** Access (`safeher_access`) and Refresh (`safeher_refresh`) tokens are set as `HttpOnly`, `Secure` (in HTTPS prod), `SameSite=Lax` cookies. Mutating requests require valid `Origin` matching `ALLOWED_ORIGINS` plus a custom CSRF header (`X-Requested-With: SafeHerWeb`).
  - **Mobile Mode (`X-Client-Platform: mobile`):** Login and Refresh return `{ accessToken, refreshToken, expiresIn }` in JSON for storage in iOS Keychain / Android Keystore (`expo-secure-store`), transmitted via `Authorization: Bearer <token>`.
- **Principal Isolation:** User tokens (`principalType: 'USER'`) are rejected outright by `AdminPermissionGuard`, and Admin accounts live in a separate `administrators` table with separate login path `/admin/auth/login` and TOTP MFA support.

```mermaid
sequenceDiagram
    actor Client as "Client (Next.js Web or Future Mobile)"
    participant API as "NestJS AuthController"
    participant DB as "PostgreSQL (users + user_sessions)"

    Client->>API: "POST /api/v1/auth/login (identifier, password, X-Client-Platform)"
    API->>DB: "Lookup user by blind index (email or phone)"
    API->>API: "Verify Argon2id hash (or dummy hash if missing)"
    API->>API: "Check lockout/rate-limit & account_status"
    API->>DB: "Create user_sessions row (hashed refresh token + familyId)"
    alt Web Client
        API-->>Client: "200 OK + Set-Cookie HttpOnly safeher_access & safeher_refresh"
    else Mobile Client
        API-->>Client: "200 OK + JSON { accessToken, refreshToken }"
    end

    Note over Client,API: "Access token expires after 10 minutes"
    Client->>API: "POST /api/v1/auth/refresh"
    API->>DB: "Validate refresh_token_hash in user_sessions"
    alt Valid & Unused Token
        API->>DB: "Mark old session rotated, issue new refresh_token_hash in same familyId"
        API-->>Client: "200 OK + rotated tokens"
    else Token Reuse Detected!
        API->>DB: "Revoke ALL sessions matching token_family_id"
        API-->>Client: "401 Unauthorized (Session compromised, re-login required)"
    end
```

---

## 8. Role-Based Access-Control (RBAC) Design

### Principles
1. **Least Privilege & Permission-Based Authorization:** Controllers never check broad role strings like `if (user.role === 'ADMIN')`. Endpoints declare fine-grained permissions via `@RequirePermissions('directory:verify')`, evaluated dynamically against the staff member's assigned roles in PostgreSQL (short-cached in Redis with immediate invalidation on role change).
2. **Strict Data-Plane Separation (Privacy Firewall):** Normal administrators and even Super Admins **cannot** browse users' trusted contacts, private journey coordinates, SOS location history, or private notes.

### Role & Permission Matrix

| Permission Code | `SUPER_ADMIN` | `DIRECTORY_MODERATOR` | `SUPPORT_AGENT` | `OPERATIONS_ANALYST` | `CONTENT_EDITOR` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `directory:read` | Yes | Yes | Yes | Yes | Yes |
| `directory:write` | Yes | Yes | No | No | No |
| `directory:verify` | Yes | Yes | No | No | No |
| `directory:suspend` | Yes | Yes | No | No | No |
| `content:manage` | Yes | No | No | No | Yes |
| `support:read_user_meta` *(status, tier, verified flags ONLY)* | Yes | No | Yes | No | No |
| `support:manage_account` *(suspend/unlock abusive account)* | Yes | No | Yes | No | No |
| `analytics:read_aggregated` *(k-anonymity >= 5)* | Yes | No | No | Yes | No |
| `admin:manage_staff` | Yes | No | No | No | No |
| `admin:manage_roles` | Yes | No | No | No | No |
| `audit:read` | Yes | No | No | No | No |
| `platform:configure` | Yes | No | No | No | No |
| **Private User SOS/Journey/Contact Data** | **DENIED** | **DENIED** | **DENIED** | **DENIED** | **DENIED** |

### End-User Authorization Rules (Anti-IDOR)
Every user-owned resource (`trusted_contacts`, `sos_alerts`, `journeys`, `journey_checkins`, `notifications`, `privacy_settings`, `subscriptions`) enforces **server-side ownership filtering (`WHERE id = :id AND user_id = :currentUserId`)** in the service/repository layer. Any mismatch returns `404 Not Found` or `403 Forbidden` uniformly without confirming whether the ID belongs to another user.

---

## 9. SOS State and Notification Architecture

### Honest Delivery Reliability Principles
- **Never display `"Delivered"` on button click.** UI shows local submission state (`Saving...` / `Queued offline`), then mirrors exact backend states.
- **Separate Alert Lifecycle from Per-Recipient Delivery Lifecycle.** One SOS alert targeting 3 trusted contacts might have Contact A `DELIVERED` (Email), Contact B `PROVIDER_ACCEPTED` (SMS carrier accepted, awaiting DLR webhook), and Contact C `FAILED` (invalid/unreachable). The alert-level status accurately surfaces `PARTIALLY_DELIVERED` and highlights the exact failure reason for Contact C.

### SOS Alert State Machine

```mermaid
stateDiagram-v2
    [*] --> ARMED : "User completes Hold-to-SOS\n(5s accidental-tap grace timer)"
    ARMED --> CANCELLED : "User cancels within grace window\n(No external messages sent)"
    ARMED --> CREATED : "Grace window elapses or user clicks Send Now"
    [*] --> CREATED : "Direct / Missed Check-in Escalation"
    CREATED --> QUEUED : "Alert & recipient snapshot committed to PostgreSQL;\nBullMQ dispatch job enqueued"
    QUEUED --> DISPATCHING : "Worker locks recipients & invokes adapters"
    DISPATCHING --> SUBMITTED : "At least one provider call initiated"
    SUBMITTED --> PROVIDER_ACCEPTED : "Provider returned 2xx & providerMessageId"
    PROVIDER_ACCEPTED --> DELIVERED : "All active recipients confirmed delivered (DLR/Sandbox)"
    PROVIDER_ACCEPTED --> PARTIALLY_DELIVERED : "Some recipients DELIVERED, others FAILED"
    DISPATCHING --> FAILED : "All initial attempts rejected/errored after retries"
    SUBMITTED --> FAILED : "All recipient dispatches failed"
    QUEUED --> CANCELLED : "User cancels before worker dispatch"
    SUBMITTED --> CANCELLED : "User marks False Alarm\n(Triggers Safe/False-Alarm follow-up notice)"
    DELIVERED --> RESOLVED : "User marks incident safe/resolved"
    PARTIALLY_DELIVERED --> RESOLVED : "User marks incident safe/resolved"
    FAILED --> RESOLVED : "User closes failed alert"
```

### Offline-Aware Web SOS Protocol
1. Before calling `POST /api/v1/sos`, the web client generates a `clientAlertUuid` (UUID v4) and records `{ clientAlertUuid, capturedAt, coordinates?, recipientIds, source }` in **IndexedDB**.
2. **If `navigator.onLine === false` or network request times out / returns network error:**
   - UI transitions to an explicit amber state: **"Offline — Alert saved locally on this device. It has NOT been sent yet. Keep this tab open or reconnect to transmit."**
   - When the browser `online` event fires (or periodic connection heartbeat succeeds while the app is open), the client submits `POST /api/v1/sos` with `Idempotency-Key: <clientAlertUuid>`.
   - The backend enforces `UNIQUE(user_id, client_alert_uuid)` so retries never create duplicate SOS records or spam trusted contacts.
3. **Honesty Boundary (Web vs. Stage 2 Mobile):** Browser Service Workers cannot guarantee silent background transmission if a user closes the browser or locks iOS Safari. This limitation is documented directly in the SOS UI and Stage 1 release notes; native SMS/background queues will be built and tested independently in Stage 2.

### Extensible Notification Adapter Architecture
- Interface `NotificationChannelAdapter`:
  - `channel`: `'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH'`
  - `send(payload): Promise<{ providerMessageId, state: 'SUBMITTED' | 'PROVIDER_ACCEPTED' | 'DELIVERED' | 'FAILED', failureCode?, failureReason? }>`
- **Stage 1 Adapters:**
  - `InAppNotificationAdapter` (writes directly to `notifications` table — guaranteed `DELIVERED` within DB transaction).
  - `SandboxEmailAdapter` & `SandboxSmsAdapter` (logs safe non-PII trace to sandbox outbox table / Mailpit in dev, supports deterministic failure test flags in non-prod environments such as `+251900000001` -> `PROVIDER_TIMEOUT`, `+251900000002` -> `RECIPIENT_REJECTED` so QA & Supertest tests verify real failure states end-to-end).

---

## 10. Security Threat Model (STRIDE & Safety-Specific Risks)

| Threat Category | Specific Risk | Severity | Technical Mitigation | Test / Verification Requirement |
| :--- | :--- | :---: | :--- | :--- |
| **Account Takeover** | Credential stuffing, brute force, password reset hijacking | Critical | Argon2id hashing, per-IP + per-identifier exponential rate limiting, uniform anti-enumeration responses, single-use hashed reset tokens (15m TTL), full session family revocation on password reset or refresh-token reuse | Supertest brute-force lockout test; token reuse revocation test |
| **Broken Access Control / IDOR** | User A reads/edits/deletes User B's contacts, journeys, or SOS alerts | Critical | Every query strictly scoped by `req.user.id` from verified JWT; UUID v4 primary keys; automated ownership guards | Cross-tenant IDOR integration tests on every user endpoint |
| **Location Data Exposure** | Database dump, backup leak, or query log reveals women's home/work movements | Critical | AES-256-GCM envelope encryption for `journey_locations` & `sos_alerts` coordinates; no breadcrumb trails by default; 24–72h auto-purge worker; redact coordinates from Pino logs | Verify DB rows contain ciphertext only; verify Pino logs redact lat/lng; verify retention purge job |
| **Insider Misuse (Admin)** | Malicious or curious admin inspects private user journeys, contacts, or SOS payloads | Critical | Strict RBAC permission matrix; zero admin endpoints returning private user records; separate `administrators` auth table + TOTP MFA; append-only `audit_logs`; k-anonymity `>= 5` on analytics | Integration test proving `SUPER_ADMIN` JWT cannot access user private routes or query private PII |
| **SOS Alert Abuse / Harassment** | Attacker adds victim's phone as "trusted contact" and floods them with fake SOS SMS | High | Opt-in verification required for external SMS/Email contacts; one-click `OPT-OUT` link on every alert; blind-indexed per-target rate limits across all accounts; max 5 contacts on Free tier | Integration test verifying opted-out/unverified target blocks SMS dispatch & target rate limit triggers |
| **XSS / CSRF / SQLi** | Script injection steals session; CSRF triggers fake SOS or deletes account; SQLi in PostGIS query | High | `HttpOnly` cookies (no JWT in `localStorage`); strict CSP + React escaping; Origin + custom header CSRF protection; Prisma parameterized queries + `$queryRaw` tagged templates only | Playwright XSS payload injection test; CSRF missing-header rejection test; SQLi fuzzing on directory search |
| **Coercive Control / Physical Exposure** | Abuser inspects open browser or phone lock-screen notification | High | Instant **Quick Exit** button (`location.replace`); generic/neutral notification preview copy by default; discreet UI toggle | Playwright Quick Exit history/state cleanup check; notification payload snapshot test |
| **Replay / Duplicate SOS** | Poor mobile/web network causes 5 duplicate alerts to fire simultaneously | Medium | `clientAlertUuid` + `Idempotency-Key` + DB `UNIQUE(user_id, client_alert_uuid)` | Concurrent duplicate `POST /sos` Supertest race condition test |

---

## 11. Development Roadmap & 5-Person Team Division

### Team Role Ownership

| Team Member | Role | Core Engineering & Product Responsibilities |
| :--- | :--- | :--- |
| **[redacted]** | Founder & Cybersecurity Specialist | Threat modeling, envelope encryption & secrets design, RBAC matrix sign-off, Proclamation 1321/2024 compliance checklist, security PR approvals, penetration & IDOR review |
| **[redacted]** | Mobile Dev, QA Lead & CTO | Stage 2 API contract validation (React Native compatibility), Jest/Supertest/Playwright test ownership, SOS failure & offline edge-case QA, CI/CD release gates |
| **[redacted]** | Full-Stack Developer | NestJS modules, Prisma schema & PostGIS SQL migrations, BullMQ workers, Next.js authenticated dashboard & API integration |
| **[redacted]** | UI/UX Expert | SafeHer design system, responsive Figma/Tailwind/shadcn components, accessible Hold-to-SOS & Quick Exit UX, Amharic/Ge'ez & Afaan Oromo layout testing |
| **[redacted]** | Marketing & Support Operations | Public website messaging (honest limitations), verified Addis Ababa support organization outreach (no fabricated entries), human translation coordination, UAT scheduling |

### 12-Week Roadmap Mapped to Implementation Phases 1–9

| Timeline | Implementation Phase | Key Deliverables & Exit Gate |
| :--- | :--- | :--- |
| **Weeks 1–2** | **Phase 1: Project Foundation & Database** | Monorepo (`apps/web`, `apps/api`, `packages/shared`, `packages/i18n`), Docker Compose (Postgres+PostGIS+Redis+Mailpit), Prisma schema + initial PostGIS migration, seed baseline, CI pipeline, UI design system foundation |
| **Weeks 2–3** | **Phase 2: Auth & User Management** | Argon2id auth, dual Web Cookie / Mobile Bearer tokens, refresh rotation + reuse detection, email verification, password reset, user profile, account deletion, public landing pages |
| **Week 4** | **Phase 3: Trusted Contacts** | Encrypted contact storage, blind indexes, contact CRUD, opt-in verification & opt-out tokens, permission toggles, anti-IDOR integration tests |
| **Weeks 5–6** | **Phase 4: SOS Workflow & Notifications** | Notification engine + Sandbox adapter, BullMQ dispatch & retry workers, SOS state machine, Hold-to-SOS + grace cancel + false-alarm update, offline IndexedDB queue & idempotency tests |
| **Weeks 6–7** | **Phase 5: Safe Journey & Check-ins** | Journey creation, PostGIS destination check, check-in countdown & missed-checkin escalation to SOS, permission-based location snapshot + 24–72h retention purge worker |
| **Week 8** | **Phase 6: Support Directory** | Multi-language directory schema (`am`/`om`/`en`), PostGIS proximity search, verified vs. unverified distinction, public/authenticated directory UI |
| **Week 9** | **Phase 7: Administration & Super Admin** | Isolated admin auth + TOTP MFA support, RBAC permission matrix, staff/role CRUD, directory verification workflow, k-anonymized analytics, immutable audit log viewer |
| **Weeks 10–11** | **Phase 8: Privacy, Security & Multilingual Hardening** | Complete Proclamation 1321/2024 consent/export flows, full Amharic + Afaan Oromo + English translation verification (`packages/i18n`), Subscription Sandbox plans (ETB 100/500/1000), OWASP/IDOR/XSS/CSRF security audit |
| **Week 12** | **Phase 9: Testing, Documentation & Controlled Demo** | Full Jest + Supertest + Playwright regression suite passing against real Postgres/PostGIS/Redis, deployment guide, security runbook, controlled founder demonstration |

---

## 12. GitHub Repository Structure & Engineering Workflow

```text
SafeHer/
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md        # Checklist: backend validation, authz test, no secrets, i18n keys
│   └── workflows/
│       ├── ci.yml                      # Lint, typecheck, build, Prisma validate, unit + Postgres/Redis integration tests
│       └── e2e.yml                     # Playwright E2E against ephemeral test stack on PRs to main
├── apps/
│   ├── web/                            # Next.js 15 frontend (Stage 1)
│   ├── api/                            # NestJS modular monolith + BullMQ workers
│   └── mobile/                         # Reserved placeholder README for Stage 2 React Native app
├── packages/
│   ├── shared/                         # Shared TypeScript enums, SOS states, RBAC permissions, Zod contracts
│   └── i18n/                           # Structured translation catalogs (en.json, am.json, om.json) + review manifest
├── infra/
│   ├── docker-compose.yml              # Postgres 16 + PostGIS 3.4, Redis 7, Mailpit (local dev)
│   ├── docker-compose.test.yml         # Isolated ephemeral test DB & Redis for CI/local QA
│   └── nginx/                          # Reference reverse proxy config with TLS & security headers
├── docs/
│   ├── architecture/                   # Blueprint, ERD, Threat Model, ADRs
│   ├── api/                            # OpenAPI exported spec
│   ├── security/                       # Incident response, backup/restore drill, Proclamation 1321/2024 notes
│   └── deployment/                     # Local setup, staging, and production runbooks
├── .env.example                        # Root Docker Compose variables
├── .gitignore
├── package.json                        # npm workspaces configuration
└── README.md
```

### Branching & Code Review Policy
- **`main`**: Always deployable; direct pushes disabled; requires green CI + **2 approvals** (including Micheal or Bethelhem on `auth`, `privacy`, `sos`, `admin` changes).
- **Feature branches:** `feat/<phase>-<module>`, `fix/<issue-id>`, `sec/<hardening-topic>` with Squash-and-Merge after passing tests.

---

## 13. Environment Variables Documentation

> **Rule:** Never commit `.env` files. Never prefix secrets, encryption keys, or internal URLs with `NEXT_PUBLIC_`.

### Root / Docker (`/.env.example`)
| Variable | Example / Format | Sensitivity | Purpose |
| :--- | :--- | :---: | :--- |
| `POSTGRES_USER` | `safeher_dev` | Internal | Local Postgres username |
| `POSTGRES_PASSWORD` | `change_me_local_only` | Secret | Local Postgres password |
| `POSTGRES_DB` | `safeher_db` | Internal | Database name |
| `REDIS_PASSWORD` | `change_me_redis` | Secret | Local Redis password |

### Backend (`/apps/api/.env.example`)
| Variable | Required | Sensitivity | Purpose |
| :--- | :---: | :---: | :--- |
| `NODE_ENV` | Yes | Public | `development` \| `test` \| `production` |
| `PORT` | Yes | Public | API port (e.g., `4000`) |
| `DATABASE_URL` | Yes | Secret | `postgresql://user:pass@localhost:5432/safeher_db?schema=public` |
| `REDIS_URL` | Yes | Secret | `redis://:pass@localhost:6379` |
| `ALLOWED_ORIGINS` | Yes | Public | Comma-separated CORS/CSRF origins (`http://localhost:3000`) |
| `JWT_ACCESS_SECRET` | Yes | Secret | Min 64-char random hex for access JWT signing |
| `JWT_REFRESH_SECRET` | Yes | Secret | Distinct 64-char secret for refresh token / session hashing salt |
| `ADMIN_JWT_ACCESS_SECRET` | Yes | Secret | Separate signing secret isolating Admin tokens from User tokens |
| `DATA_ENCRYPTION_KEY_V1` | Yes | Critical Secret | 32-byte base64 AES-256-GCM key for PII & location envelope encryption |
| `CURRENT_ENCRYPTION_KEY_VERSION` | Yes | Internal | Active encryption key version (`1`) |
| `BLIND_INDEX_HMAC_KEY` | Yes | Critical Secret | 32-byte base64 HMAC-SHA256 key for email/phone blind indexes |
| `COOKIE_DOMAIN` | Prod | Internal | Cookie domain (omit for localhost) |
| `COOKIE_SECURE` | Yes | Internal | `false` on local HTTP, `true` in staging/prod HTTPS |
| `NOTIFICATION_MODE` | Yes | Internal | `sandbox` (Stage 1 default) \| `smtp` \| `live` |
| `SMTP_HOST` / `SMTP_PORT` | Optional | Internal | Local Mailpit (`localhost:1025`) or transactional SMTP host |
| `PAYMENT_PROVIDER_MODE` | Yes | Internal | `sandbox` (Stage 1 default) |
| `LOCATION_RETENTION_DEFAULT_HOURS` | Yes | Internal | Default TTL for `journey_locations` (`24`) |
| `ENABLE_SWAGGER` | Yes | Internal | `true` in dev/staging, `false` in production |

### Frontend (`/apps/web/.env.example`)
| Variable | Required | Sensitivity | Purpose |
| :--- | :---: | :---: | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | Public | Canonical web app URL (`http://localhost:3000`) |
| `NEXT_PUBLIC_API_BASE_URL` | Yes | Public | Public API prefix (`/api/v1` via Next proxy or `http://localhost:4000/api/v1`) |
| `INTERNAL_API_BASE_URL` | Yes | Internal (SSR) | Server-side container URL for Next.js Server Components (`http://api:4000/api/v1`) |
| `NEXT_PUBLIC_ENV_LABEL` | Optional | Public | Displays `SANDBOX` banner in test/demo environments |

---

## 14. Local Development & Deployment Strategy

### Observed Local Workstation Status (Pre-Phase 1)
Direct environment inspection on this Windows development machine found:
- **Available:** `Node.js v22.18.0`, `npm 10.9.3`, `Git 2.56.1`, `Python 3.13`.
- **Not Yet Installed on PATH / Services:** `docker`, `psql` (PostgreSQL + PostGIS), `redis-cli` (Redis), `pnpm`, `yarn`.

### Local Development Strategy
1. **Package Manager:** Use **npm workspaces** (`npm 10.9.3`, already installed) across `apps/web`, `apps/api`, `packages/shared`, and `packages/i18n` so all 5 team members run identical commands with zero extra package-manager installation friction.
2. **Infrastructure Services (Docker Compose Recommended):**
   - `infra/docker-compose.yml` provisions `postgis/postgis:16-3.4-alpine`, `redis:7-alpine`, and `axllent/mailpit` (captures sandbox verification/SOS emails locally with zero external leaks).
   - **Action Needed Before Phase 1 Execution:** Install Docker Desktop (with WSL2 backend) on Windows—or provision native PostgreSQL 16 + PostGIS + Redis or a dedicated cloud dev DB (e.g., Neon/Supabase PostGIS + Upstash Redis) for running Prisma migrations and real integration tests.
3. **Database Migration & Seeding Workflow:**
   - Migrations strictly managed via `prisma migrate dev` (never `db push` in shared branches).
   - Seed script (`prisma/seed.ts`) creates **strictly fictional** Ethiopian test personas (e.g., `hanna.tesfaye.test@example.com`, fictional Bole/Yeka/Kirkos support entries marked `UNVERIFIED` or `SAMPLE_DEMO` clearly), default RBAC roles/permissions, and the 4 ETB subscription plans.

### Deployment & Operations Blueprint (Staging / Future Production)
- **Containerized Topology:** Separate runtime containers from the same codebase:
  1. `safeher-web` (Next.js standalone server)
  2. `safeher-api` (NestJS REST API)
  3. `safeher-worker` (BullMQ background job consumer — scaled independently without HTTP exposure)
- **Database Backups & Recovery:** Automated daily encrypted `pg_dump` + PostgreSQL WAL archiving to restricted object storage, paired with quarterly restore drills to an isolated test DB.
- **Monitoring & Logging:** `nestjs-pino` structured JSON logs with explicit path/field redaction (`password`, `token`, `coordinates`, `phone`, `email`, `authorization`, `cookie`). Every HTTP request receives a `X-Request-Id` correlation header.
- **Compliance & Hosting Note (Proclamation No. 1321/2024):** Before public production launch, obtain qualified Ethiopian legal review regarding cross-border data transfer rules, user consent language in Amharic/Afaan Oromo/English, and incident breach notification SLAs.

---

## 15. Missing Decisions, Technical Risks & Recommendations

Please review and confirm the following **6 decisions** before we begin **Phase 1: Project Foundation & Database**:

| # | Missing Decision / Risk | Tradeoff & Risk | Principal Architect Recommendation |
| :- | :--- | :--- | :--- |
| **1** | **Local Postgres + PostGIS + Redis Environment** | `docker`, `psql`, and `redis-cli` are not installed on this workstation. Integration tests (PostGIS, Prisma migrations, BullMQ SOS retries) must run against real PostgreSQL+PostGIS and Redis—never mocks. | **Install Docker Desktop (WSL2)** to run `infra/docker-compose.yml`, OR let us know if you prefer connecting `.env` to a managed dev PostgreSQL+PostGIS + Redis service. |
| **2** | **Primary Login Identifier (Email vs. Phone vs. Both)** | Many Ethiopian women rely primarily on phone numbers (`+251 9...` / `+251 7...`), yet Stage 1 lacks an active Ethiopian SMS aggregator contract for real phone OTP verification. | **Require Email + Password for Stage 1 registration & verification** (testable via Mailpit/SMTP immediately), while storing optional Ethiopian E.164 phone in `users` so Stage 2 seamlessly enables Phone OTP login once an SMS contract is signed. |
| **3** | **SOS Accidental-Tap Protection vs. Immediate Dispatch** | Instant 1-tap dispatch risks false alarms; complex confirmation modals slow down emergencies. | Implement **Hold-to-Trigger (1.5s tactile hold, plus accessible keyboard modal)** leading to a **5-second cancelable `ARMED` countdown** (with an instant `"Send Now"` skip button), and allow post-dispatch `"Cancel / False Alarm"` follow-up notifications. |
| **4** | **Trusted Contact Verification Strictness** | Sending SOS alerts to unverified contacts creates a vector for abusing strangers' phone numbers (`alert spam`). Requiring verification blocks testing if contacts ignore links. | Require **opt-in verification (`VERIFIED`) before live SMS/Email dispatch**, while supporting **in-app/sandbox verification acceptance** in Stage 1 so you can verify and test end-to-end safely. |
| **5** | **Package Manager (`npm` workspaces vs. `pnpm`)** | Section 3 mentions Node/TypeScript; `npm 10.9.3` is installed here, whereas `pnpm` is not installed. | Use **`npm` workspaces** across the monorepo for zero setup friction across all 5 developers. |
| **6** | **Support Directory Seed Data Ethics** | Section 10 strictly forbids inventing real organizations or telephone numbers. | Seed only **clearly labeled fictional/sandbox demo entries** (e.g., `[DEMO] Addis Support Center — +251 900 000 101`) until Kidist/team manually enters and verifies authentic Ethiopian organizations in Phase 6/7. |
