ALTER TABLE "procurement_projects" ADD COLUMN "other_costs_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "submitted_at" timestamp with time zone;