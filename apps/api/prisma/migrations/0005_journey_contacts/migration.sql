ALTER TABLE "journeys" ADD COLUMN "start_label_encrypted" TEXT, ADD COLUMN "notify_on_missed" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "journey_contacts" (
  "journey_id" UUID NOT NULL, "contact_id" UUID NOT NULL,
  CONSTRAINT "journey_contacts_pkey" PRIMARY KEY ("journey_id", "contact_id"),
  CONSTRAINT "journey_contacts_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "journeys"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "journey_contacts_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "trusted_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "journey_contacts_contact_id_idx" ON "journey_contacts"("contact_id");
