ALTER TABLE "receipts" ADD COLUMN "in_store" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "sent_on" date;--> statement-breakpoint
CREATE INDEX "receipts_held" ON "receipts" USING btree ("studio_id") WHERE "receipts"."in_store" and "receipts"."sent_on" is null;