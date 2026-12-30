CREATE TABLE "build_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"build_id" uuid NOT NULL,
	"who" text NOT NULL,
	"day" date NOT NULL,
	"minutes" integer NOT NULL,
	"rate_fils" integer NOT NULL,
	"by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "build_hours_values" CHECK ("build_hours"."minutes" between 1 and 1440 and "build_hours"."rate_fils" >= 0)
);
--> statement-breakpoint
CREATE TABLE "builds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"stage" text DEFAULT 'to_make' NOT NULL,
	"due_on" date NOT NULL,
	"assignee_id" uuid,
	"planned_minutes" integer NOT NULL,
	"rate_fils" integer NOT NULL,
	"planned_materials_fils" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"started_at" timestamp with time zone,
	"made_at" timestamp with time zone,
	"checked_by_id" uuid,
	"out_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "builds_values" CHECK ("builds"."quantity" > 0 and "builds"."planned_minutes" > 0 and "builds"."rate_fils" > 0 and "builds"."planned_materials_fils" >= 0 and "builds"."stage" in ('to_make', 'making', 'made', 'out', 'stopped'))
);
--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "build_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "workshop_rate_fils" integer;--> statement-breakpoint
ALTER TABLE "build_hours" ADD CONSTRAINT "build_hours_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_hours" ADD CONSTRAINT "build_hours_build_id_builds_id_fk" FOREIGN KEY ("build_id") REFERENCES "public"."builds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_hours" ADD CONSTRAINT "build_hours_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_checked_by_id_users_id_fk" FOREIGN KEY ("checked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "build_hours_build" ON "build_hours" USING btree ("build_id");--> statement-breakpoint
CREATE INDEX "build_hours_day" ON "build_hours" USING btree ("studio_id","day");--> statement-breakpoint
CREATE INDEX "builds_studio" ON "builds" USING btree ("studio_id","stage");--> statement-breakpoint
CREATE INDEX "builds_lead" ON "builds" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "builds_item" ON "builds" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_build_id_builds_id_fk" FOREIGN KEY ("build_id") REFERENCES "public"."builds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_moves_build" ON "stock_moves" USING btree ("build_id");