CREATE TABLE "item_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"was" text NOT NULL,
	"now" text NOT NULL,
	"why" text,
	"user_id" uuid,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedule_signs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"side" text NOT NULL,
	"user_id" uuid,
	"by_name" text NOT NULL,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "po_lines" ADD COLUMN "confirmed" text;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD COLUMN "skips" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD COLUMN "mockup_of" uuid;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD COLUMN "mockup_note" text;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD COLUMN "mockup_done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "pack_size" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "min_qty" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "single_reason" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "query" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "query_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "query_answer" text;--> statement-breakpoint
ALTER TABLE "rfq_items" ADD COLUMN "asks" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "buy_papers" jsonb;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "buy_papers_by" text;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "buy_papers_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "item_changes" ADD CONSTRAINT "item_changes_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_changes" ADD CONSTRAINT "item_changes_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_changes" ADD CONSTRAINT "item_changes_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_changes" ADD CONSTRAINT "item_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_signs" ADD CONSTRAINT "schedule_signs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_signs" ADD CONSTRAINT "schedule_signs_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_signs" ADD CONSTRAINT "schedule_signs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_changes_studio" ON "item_changes" USING btree ("studio_id","created_at");--> statement-breakpoint
CREATE INDEX "item_changes_lead" ON "item_changes" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "item_changes_item" ON "item_changes" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_signs_one" ON "schedule_signs" USING btree ("lead_id","side");--> statement-breakpoint
ALTER TABLE "procurement_items" ADD CONSTRAINT "procurement_items_mockup_of_procurement_items_id_fk" FOREIGN KEY ("mockup_of") REFERENCES "public"."procurement_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "procurement_items_mockup" ON "procurement_items" USING btree ("mockup_of");