ALTER TABLE "client_payments" ADD COLUMN "bill_to" jsonb;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "bill_to" jsonb;