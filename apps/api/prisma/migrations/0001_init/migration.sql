-- Enable PostGIS extension for geographic spatial queries
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enums
CREATE TYPE "Locale" AS ENUM ('en', 'am', 'om');
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE "ClientPlatform" AS ENUM ('web', 'mobile');
CREATE TYPE "AuthTokenPurpose" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');
CREATE TYPE "ContactVerificationStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'EXPIRED', 'OPTED_OUT');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'PUSH');
CREATE TYPE "NotificationCategory" AS ENUM ('SOS', 'JOURNEY', 'CONTACT_VERIFICATION', 'SECURITY', 'ACCOUNT');
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'READ');
CREATE TYPE "SosAlertStatus" AS ENUM ('ARMED', 'CREATED', 'QUEUED', 'DISPATCHING', 'SUBMITTED', 'PROVIDER_ACCEPTED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED', 'CANCELLED', 'RESOLVED');
CREATE TYPE "SosTriggerMode" AS ENUM ('HOLD_BUTTON', 'KEYBOARD_CONFIRM', 'MISSED_CHECKIN');
CREATE TYPE "SosSource" AS ENUM ('WEB', 'WEB_OFFLINE_SYNC', 'MOBILE', 'JOURNEY_ESCALATION');
CREATE TYPE "AlertRecipientStatus" AS ENUM ('PENDING', 'QUEUED', 'SUBMITTED', 'PROVIDER_ACCEPTED', 'DELIVERED', 'FAILED', 'OPTED_OUT');
CREATE TYPE "DeliveryAttemptStatus" AS ENUM ('INITIATED', 'SUBMITTED', 'PROVIDER_ACCEPTED', 'DELIVERED', 'FAILED');
CREATE TYPE "JourneyStatus" AS ENUM ('PLANNED', 'ACTIVE', 'CHECKIN_OVERDUE', 'ESCALATED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "CheckinStatus" AS ENUM ('SCHEDULED', 'REMINDED', 'CONFIRMED', 'MISSED', 'ESCALATED');
CREATE TYPE "SupportCategory" AS ENUM ('SHELTER', 'LEGAL_AID', 'MEDICAL', 'COUNSELING', 'HOTLINE', 'COMMUNITY_SUPPORT');
CREATE TYPE "VerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED', 'SUSPENDED');
CREATE TYPE "ConsentType" AS ENUM ('TERMS_AND_PRIVACY', 'AGE_18_PLUS_CONFIRMATION', 'LOCATION_SHARING_SOS', 'LOCATION_SHARING_JOURNEY', 'TRUSTED_CONTACT_DISPATCH');
CREATE TYPE "DataExportStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'EXPIRED', 'FAILED');
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED', 'EXPIRED');
CREATE TYPE "PaymentProvider" AS ENUM ('SANDBOX', 'CHAPA', 'TELEBIRR');
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');
CREATE TYPE "AdminStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED');
CREATE TYPE "ActorType" AS ENUM ('USER', 'ADMIN', 'SYSTEM');

-- Tables
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email_encrypted" TEXT,
    "email_blind_index" VARCHAR(64),
    "phone_encrypted" TEXT,
    "phone_blind_index" VARCHAR(64),
    "password_hash" TEXT NOT NULL,
    "is_email_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_phone_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_adult_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "account_status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "preferred_locale" "Locale" NOT NULL DEFAULT 'en',
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_identifier_required_chk" CHECK ("email_blind_index" IS NOT NULL OR "phone_blind_index" IS NOT NULL)
);

CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "display_name_encrypted" TEXT,
    "city" VARCHAR(100),
    "sub_city" VARCHAR(100),
    "emergency_note_encrypted" TEXT,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "refresh_token_hash" VARCHAR(64) NOT NULL,
    "token_family_id" UUID NOT NULL,
    "client_platform" "ClientPlatform" NOT NULL,
    "user_agent_hash" VARCHAR(64),
    "ip_prefix" VARCHAR(64),
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auth_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" "AuthTokenPurpose" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "trusted_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name_encrypted" TEXT NOT NULL,
    "relationship" VARCHAR(60) NOT NULL,
    "phone_encrypted" TEXT,
    "phone_blind_index" VARCHAR(64),
    "email_encrypted" TEXT,
    "email_blind_index" VARCHAR(64),
    "preferred_channel" "NotificationChannel" NOT NULL DEFAULT 'SMS',
    "verification_status" "ContactVerificationStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "can_receive_sos" BOOLEAN NOT NULL DEFAULT true,
    "can_receive_journey" BOOLEAN NOT NULL DEFAULT true,
    "opted_out" BOOLEAN NOT NULL DEFAULT false,
    "priority_order" INTEGER NOT NULL DEFAULT 1,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trusted_contacts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contact_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contact_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "status" "ContactVerificationStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "journeys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "destination_label_encrypted" TEXT NOT NULL,
    "destination_point" geography(Point, 4326),
    "arrival_radius_meters" INTEGER NOT NULL DEFAULT 150,
    "status" "JourneyStatus" NOT NULL DEFAULT 'PLANNED',
    "share_location_enabled" BOOLEAN NOT NULL DEFAULT false,
    "checkin_interval_minutes" INTEGER NOT NULL DEFAULT 15,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "started_at" TIMESTAMPTZ(6),
    "expected_arrival_at" TIMESTAMPTZ(6) NOT NULL,
    "next_checkin_due_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "journeys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sos_alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "client_alert_uuid" UUID NOT NULL,
    "journey_id" UUID,
    "source" "SosSource" NOT NULL,
    "current_status" "SosAlertStatus" NOT NULL DEFAULT 'CREATED',
    "trigger_mode" "SosTriggerMode" NOT NULL,
    "location_encrypted" TEXT,
    "accuracy_meters" INTEGER,
    "user_note_encrypted" TEXT,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "triggered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sos_alerts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sos_state_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "alert_id" UUID NOT NULL,
    "from_status" "SosAlertStatus",
    "to_status" "SosAlertStatus" NOT NULL,
    "reason" VARCHAR(255),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sos_state_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "alert_recipients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "alert_id" UUID NOT NULL,
    "trusted_contact_id" UUID,
    "recipient_label_snapshot" VARCHAR(120) NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "delivery_status" "AlertRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "last_attempt_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "alert_recipients_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "alert_delivery_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "alert_recipient_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "provider_name" VARCHAR(60) NOT NULL,
    "provider_message_id" VARCHAR(120),
    "status" "DeliveryAttemptStatus" NOT NULL,
    "failure_code" VARCHAR(80),
    "failure_reason" VARCHAR(255),
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_ack_at" TIMESTAMPTZ(6),

    CONSTRAINT "alert_delivery_attempts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "journey_checkins" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "journey_id" UUID NOT NULL,
    "status" "CheckinStatus" NOT NULL DEFAULT 'SCHEDULED',
    "scheduled_at" TIMESTAMPTZ(6) NOT NULL,
    "responded_at" TIMESTAMPTZ(6),
    "escalated_at" TIMESTAMPTZ(6),
    "note_encrypted" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journey_checkins_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "journey_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "journey_id" UUID NOT NULL,
    "coordinates_encrypted" TEXT NOT NULL,
    "accuracy_meters" INTEGER,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purge_after_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "journey_locations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_organizations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name_en" VARCHAR(180) NOT NULL,
    "name_am" VARCHAR(180),
    "name_om" VARCHAR(180),
    "category" "SupportCategory" NOT NULL,
    "description_en" TEXT NOT NULL,
    "description_am" TEXT,
    "description_om" TEXT,
    "city" VARCHAR(100) NOT NULL DEFAULT 'Addis Ababa',
    "sub_city" VARCHAR(100),
    "address_text" TEXT NOT NULL,
    "location" geography(Point, 4326),
    "phone_numbers" TEXT[] NOT NULL,
    "email" VARCHAR(180),
    "website" VARCHAR(255),
    "languages_supported" "Locale"[] NOT NULL,
    "operating_hours" VARCHAR(160),
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "last_verified_at" TIMESTAMPTZ(6),
    "is_demo_entry" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "support_organizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_type" VARCHAR(80) NOT NULL,
    "title_en" VARCHAR(160) NOT NULL,
    "title_am" VARCHAR(160),
    "title_om" VARCHAR(160),
    "is_free" BOOLEAN NOT NULL DEFAULT true,
    "requires_appointment" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "support_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "administrators" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(180) NOT NULL,
    "full_name" VARCHAR(140) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "mfa_secret_encrypted" TEXT,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "status" "AdminStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "administrators_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "organization_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "administrator_id" UUID,
    "previous_status" "VerificationStatus" NOT NULL,
    "new_status" "VerificationStatus" NOT NULL,
    "verification_notes" TEXT NOT NULL,
    "evidence_reference" VARCHAR(255),
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "title_key" VARCHAR(120) NOT NULL,
    "body_key" VARCHAR(120) NOT NULL,
    "template_params" JSONB,
    "provider_name" VARCHAR(60),
    "failure_reason" VARCHAR(255),
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sms_enabled" BOOLEAN NOT NULL DEFAULT true,
    "push_enabled" BOOLEAN NOT NULL DEFAULT false,
    "neutral_preview_only" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_consents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "consent_type" "ConsentType" NOT NULL,
    "policy_version" VARCHAR(32) NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "ip_prefix" VARCHAR(64),
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "privacy_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "allow_location_in_sos" BOOLEAN NOT NULL DEFAULT false,
    "allow_location_in_journey" BOOLEAN NOT NULL DEFAULT false,
    "discreet_mode_enabled" BOOLEAN NOT NULL DEFAULT false,
    "location_retention_hours" INTEGER NOT NULL DEFAULT 24,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "privacy_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "data_export_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "status" "DataExportStatus" NOT NULL DEFAULT 'PENDING',
    "object_key" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_export_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(50) NOT NULL,
    "name_en" VARCHAR(100) NOT NULL,
    "name_am" VARCHAR(100),
    "name_om" VARCHAR(100),
    "price_etb" INTEGER NOT NULL,
    "duration_days" INTEGER,
    "feature_limits" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "provider" "PaymentProvider" NOT NULL DEFAULT 'SANDBOX',
    "provider_subscription_ref" VARCHAR(120),
    "current_period_start" TIMESTAMPTZ(6) NOT NULL,
    "current_period_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "subscription_id" UUID,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "provider" "PaymentProvider" NOT NULL DEFAULT 'SANDBOX',
    "provider_tx_ref" VARCHAR(120),
    "amount_etb" INTEGER NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'ETB',
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'INITIATED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(60) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "is_system_role" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(80) NOT NULL,
    "module" VARCHAR(50) NOT NULL,
    "description" VARCHAR(255) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "administrator_roles" (
    "administrator_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "administrator_roles_pkey" PRIMARY KEY ("administrator_id","role_id")
);

CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_type" "ActorType" NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "target_type" VARCHAR(60) NOT NULL,
    "target_id" UUID,
    "metadata_redacted" JSONB,
    "ip_prefix" VARCHAR(64),
    "request_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- Unique Indexes
CREATE UNIQUE INDEX "users_email_blind_index_key" ON "users"("email_blind_index");
CREATE UNIQUE INDEX "users_phone_blind_index_key" ON "users"("phone_blind_index");
CREATE UNIQUE INDEX "user_profiles_user_id_key" ON "user_profiles"("user_id");
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");
CREATE UNIQUE INDEX "trusted_contacts_user_id_phone_blind_index_key" ON "trusted_contacts"("user_id", "phone_blind_index");
CREATE UNIQUE INDEX "trusted_contacts_user_id_email_blind_index_key" ON "trusted_contacts"("user_id", "email_blind_index");
CREATE UNIQUE INDEX "contact_verifications_token_hash_key" ON "contact_verifications"("token_hash");
CREATE UNIQUE INDEX "sos_alerts_user_id_client_alert_uuid_key" ON "sos_alerts"("user_id", "client_alert_uuid");
CREATE UNIQUE INDEX "alert_recipients_alert_id_trusted_contact_id_key" ON "alert_recipients"("alert_id", "trusted_contact_id");
CREATE UNIQUE INDEX "notification_preferences_user_id_category_key" ON "notification_preferences"("user_id", "category");
CREATE UNIQUE INDEX "privacy_settings_user_id_key" ON "privacy_settings"("user_id");
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");
CREATE UNIQUE INDEX "payment_transactions_idempotency_key_key" ON "payment_transactions"("idempotency_key");
CREATE UNIQUE INDEX "administrators_email_key" ON "administrators"("email");
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- Standard & Spatial Indexes
CREATE INDEX "user_sessions_user_id_is_revoked_idx" ON "user_sessions"("user_id", "is_revoked");
CREATE INDEX "user_sessions_token_family_id_idx" ON "user_sessions"("token_family_id");
CREATE INDEX "auth_tokens_user_id_purpose_idx" ON "auth_tokens"("user_id", "purpose");
CREATE INDEX "trusted_contacts_phone_blind_index_idx" ON "trusted_contacts"("phone_blind_index");
CREATE INDEX "trusted_contacts_email_blind_index_idx" ON "trusted_contacts"("email_blind_index");
CREATE INDEX "contact_verifications_contact_id_status_idx" ON "contact_verifications"("contact_id", "status");
CREATE INDEX "sos_alerts_user_id_triggered_at_idx" ON "sos_alerts"("user_id", "triggered_at" DESC);
CREATE INDEX "sos_state_events_alert_id_created_at_idx" ON "sos_state_events"("alert_id", "created_at");
CREATE INDEX "alert_delivery_attempts_alert_recipient_id_attempt_number_idx" ON "alert_delivery_attempts"("alert_recipient_id", "attempt_number");
CREATE INDEX "journeys_user_id_status_idx" ON "journeys"("user_id", "status");
CREATE INDEX "journeys_next_checkin_due_at_idx" ON "journeys"("next_checkin_due_at");
CREATE INDEX "journeys_destination_point_gist_idx" ON "journeys" USING GIST ("destination_point");
CREATE INDEX "journey_checkins_journey_id_scheduled_at_idx" ON "journey_checkins"("journey_id", "scheduled_at");
CREATE INDEX "journey_checkins_status_scheduled_at_idx" ON "journey_checkins"("status", "scheduled_at");
CREATE INDEX "journey_locations_journey_id_captured_at_idx" ON "journey_locations"("journey_id", "captured_at" DESC);
CREATE INDEX "journey_locations_purge_after_at_idx" ON "journey_locations"("purge_after_at");
CREATE INDEX "support_organizations_category_verification_status_is_active_idx" ON "support_organizations"("category", "verification_status", "is_active");
CREATE INDEX "support_organizations_city_sub_city_idx" ON "support_organizations"("city", "sub_city");
CREATE INDEX "support_organizations_location_gist_idx" ON "support_organizations" USING GIST ("location");
CREATE INDEX "support_services_organization_id_idx" ON "support_services"("organization_id");
CREATE INDEX "organization_verifications_organization_id_verified_at_idx" ON "organization_verifications"("organization_id", "verified_at" DESC);
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);
CREATE INDEX "user_consents_user_id_consent_type_granted_at_idx" ON "user_consents"("user_id", "consent_type", "granted_at" DESC);
CREATE INDEX "data_export_requests_user_id_created_at_idx" ON "data_export_requests"("user_id", "created_at" DESC);
CREATE INDEX "subscriptions_user_id_status_idx" ON "subscriptions"("user_id", "status");
CREATE INDEX "payment_transactions_user_id_created_at_idx" ON "payment_transactions"("user_id", "created_at" DESC);
CREATE INDEX "audit_logs_actor_type_actor_id_created_at_idx" ON "audit_logs"("actor_type", "actor_id", "created_at" DESC);
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- Foreign Keys
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trusted_contacts" ADD CONSTRAINT "trusted_contacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contact_verifications" ADD CONSTRAINT "contact_verifications_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "trusted_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "journeys"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sos_state_events" ADD CONSTRAINT "sos_state_events_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "sos_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "sos_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_trusted_contact_id_fkey" FOREIGN KEY ("trusted_contact_id") REFERENCES "trusted_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "alert_delivery_attempts" ADD CONSTRAINT "alert_delivery_attempts_alert_recipient_id_fkey" FOREIGN KEY ("alert_recipient_id") REFERENCES "alert_recipients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journey_checkins" ADD CONSTRAINT "journey_checkins_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "journeys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journey_locations" ADD CONSTRAINT "journey_locations_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "journeys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "support_services" ADD CONSTRAINT "support_services_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "support_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_verifications" ADD CONSTRAINT "organization_verifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "support_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_verifications" ADD CONSTRAINT "organization_verifications_administrator_id_fkey" FOREIGN KEY ("administrator_id") REFERENCES "administrators"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "privacy_settings" ADD CONSTRAINT "privacy_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "data_export_requests" ADD CONSTRAINT "data_export_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "administrator_roles" ADD CONSTRAINT "administrator_roles_administrator_id_fkey" FOREIGN KEY ("administrator_id") REFERENCES "administrators"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "administrator_roles" ADD CONSTRAINT "administrator_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
