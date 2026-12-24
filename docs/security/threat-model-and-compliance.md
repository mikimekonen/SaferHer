# SafeHer Ethiopia — Security Architecture & Compliance Notes

## 1. Encryption & Data Protection Standards

- **Password Hashing:** `Argon2id` (`memoryCost: 65536` KiB, `timeCost: 3`, `parallelism: 1`). Unknown-identifier login attempts execute a dummy Argon2 verification to prevent timing-based account enumeration.
- **Application-Layer Envelope Encryption (`AES-256-GCM`):**
  - Used for sensitive columns: `users.email_encrypted`, `users.phone_encrypted`, `user_profiles.display_name_encrypted`, `user_profiles.emergency_note_encrypted`, `trusted_contacts.*_encrypted`, `sos_alerts.location_encrypted`, `sos_alerts.user_note_encrypted`, `journey_locations.coordinates_encrypted`, and `administrators.mfa_secret_encrypted`.
  - Format: `v<keyVersion>:<ivBase64>:<authTagBase64>:<ciphertextBase64>` using a random 96-bit IV per record.
  - Supports versioned key rotation via `DATA_ENCRYPTION_KEY_V1`, `DATA_ENCRYPTION_KEY_V2`, etc.
- **Blind Indexing (`HMAC-SHA256`):**
  - Normalized email and E.164 phone strings are keyed-hashed via `BLIND_INDEX_HMAC_KEY` for exact equality lookups, uniqueness constraints, and cross-account anti-harassment rate limiting without exposing plaintext identifiers in indexes.
- **Session & Token Security:**
  - Refresh tokens and password-reset / email-verification tokens are stored only as `SHA-256` digests.
  - Refresh token reuse revokes the entire `token_family_id`.

## 2. Ethiopia Personal Data Protection Proclamation No. 1321/2024 Considerations

> **Legal Disclaimer:** This engineering checklist supports privacy-by-design and does **not** replace formal review by qualified Ethiopian legal counsel before public launch.

- **Lawful & Explicit Consent:** Granular opt-in tracking in `user_consents` with timestamp, `policy_version`, and revocation timestamps.
- **Data Minimization & Retention:** Continuous GPS trails are not collected by default; `journey_locations` enforce an automatic expiration timestamp (`purge_after_at`, default 24h, max 72h).
- **Data Subject Rights:** Endpoints reserved for personal data access/export (`/api/v1/privacy/export`), profile correction (`/api/v1/users/me/profile`), consent withdrawal (`/api/v1/privacy/consents`), and full erasure (`/api/v1/users/me`).
- **Cross-Border Transfers:** Hosting region selection must undergo qualified legal review prior to production deployment with real Ethiopian users' personal data.

## 3. Backup & Recovery Policy (Target Production Baseline)

1. Automated encrypted daily `pg_dump` + WAL archiving to restricted object storage in an approved region.
2. Separate backup encryption keys from application runtime secrets.
3. Quarterly automated restore drill into an isolated verification database before major releases.
