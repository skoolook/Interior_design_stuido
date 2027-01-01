ALTER TABLE "purchase_orders" ADD COLUMN "owner_says" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "checked_by_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "owner_says" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "owner_order_aed" integer;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "owner_quote_aed" integer;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "stand_in_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "stand_in_until" date;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_checked_by_id_users_id_fk" FOREIGN KEY ("checked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD CONSTRAINT "studio_settings_stand_in_id_users_id_fk" FOREIGN KEY ("stand_in_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;