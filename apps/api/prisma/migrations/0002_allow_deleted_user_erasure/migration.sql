-- Allow deleted (erased) accounts to clear email/phone blind indexes while enforcing identifier presence for all non-deleted accounts.
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_identifier_required_chk";

ALTER TABLE "users" ADD CONSTRAINT "users_identifier_required_chk"
  CHECK ("account_status" = 'DELETED' OR "email_blind_index" IS NOT NULL OR "phone_blind_index" IS NOT NULL);
