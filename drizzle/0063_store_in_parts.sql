ALTER TABLE "receipt_lines" ADD COLUMN "sent" numeric(14, 3) DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "receipt_lines" SET "sent" = "accepted" FROM "receipts" WHERE "receipts"."id" = "receipt_lines"."receipt_id" AND "receipts"."in_store" AND "receipts"."sent_on" IS NOT NULL;
