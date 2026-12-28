ALTER TABLE "pay_lines" ADD COLUMN "off_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "time_off" ADD COLUMN "unpaid" boolean DEFAULT false NOT NULL;