CREATE TABLE "site_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"no" integer NOT NULL,
	"title" text NOT NULL,
	"reason" text,
	"net_fils" bigint NOT NULL,
	"vat_fils" bigint DEFAULT 0 NOT NULL,
	"cost_fils" bigint DEFAULT 0 NOT NULL,
	"extra_days" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp (3) with time zone,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"note" text,
	CONSTRAINT "site_changes_values" CHECK ("site_changes"."net_fils" >= 0 and "site_changes"."vat_fils" >= 0 and "site_changes"."cost_fils" >= 0 and "site_changes"."extra_days" >= 0 and "site_changes"."status" in ('draft', 'sent', 'approved', 'declined'))
);
--> statement-breakpoint
CREATE TABLE "site_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"report_id" uuid,
	"snag_id" uuid,
	"after" boolean DEFAULT false NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"day" date NOT NULL,
	"author_id" uuid,
	"crew" jsonb NOT NULL,
	"done" text NOT NULL,
	"held_up" text,
	"shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "snags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"no" integer NOT NULL,
	"place" text NOT NULL,
	"title" text NOT NULL,
	"trade" text,
	"assignee_id" uuid,
	"due_on" date,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"created_by_id" uuid,
	"by_client" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fixed_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "snags_status" CHECK ("snags"."status" in ('open', 'fixed', 'closed'))
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "job_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "handed_over_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "handed_over_by" text;--> statement-breakpoint
ALTER TABLE "site_changes" ADD CONSTRAINT "site_changes_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_changes" ADD CONSTRAINT "site_changes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_changes" ADD CONSTRAINT "site_changes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_photos" ADD CONSTRAINT "site_photos_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_photos" ADD CONSTRAINT "site_photos_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_photos" ADD CONSTRAINT "site_photos_report_id_site_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."site_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_photos" ADD CONSTRAINT "site_photos_snag_id_snags_id_fk" FOREIGN KEY ("snag_id") REFERENCES "public"."snags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reports" ADD CONSTRAINT "site_reports_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reports" ADD CONSTRAINT "site_reports_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reports" ADD CONSTRAINT "site_reports_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_changes_no" ON "site_changes" USING btree ("lead_id","no");--> statement-breakpoint
CREATE INDEX "site_changes_studio" ON "site_changes" USING btree ("studio_id","status");--> statement-breakpoint
CREATE INDEX "site_photos_lead" ON "site_photos" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "site_photos_report" ON "site_photos" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "site_photos_snag" ON "site_photos" USING btree ("snag_id");--> statement-breakpoint
CREATE INDEX "site_photos_studio" ON "site_photos" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_reports_day" ON "site_reports" USING btree ("lead_id","day");--> statement-breakpoint
CREATE INDEX "site_reports_studio" ON "site_reports" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "snags_no" ON "snags" USING btree ("lead_id","no");--> statement-breakpoint
CREATE INDEX "snags_studio" ON "snags" USING btree ("studio_id","status");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_job_token_unique" UNIQUE("job_token");