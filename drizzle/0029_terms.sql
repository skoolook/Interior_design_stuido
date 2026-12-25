CREATE TABLE "job_delays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"no" integer NOT NULL,
	"cause" text NOT NULL,
	"what" text NOT NULL,
	"started_on" date NOT NULL,
	"ended_on" date,
	"status" text DEFAULT 'noted' NOT NULL,
	"days" integer,
	"notice_on" date,
	"sent_at" timestamp (3) with time zone,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"note" text,
	"auto_key" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_delays_values" CHECK (("job_delays"."ended_on" is null or "job_delays"."ended_on" >= "job_delays"."started_on") and ("job_delays"."days" is null or "job_delays"."days" between 1 and 730) and "job_delays"."status" in ('noted', 'sent', 'agreed', 'discuss', 'dropped'))
);
--> statement-breakpoint
CREATE TABLE "job_terms" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"finish_on" date,
	"notice_days" integer DEFAULT 28 NOT NULL,
	"penalty_fils" bigint DEFAULT 0 NOT NULL,
	"penalty_cap_pct" integer DEFAULT 10 NOT NULL,
	"retention_bps" integer DEFAULT 0 NOT NULL,
	"defects_months" integer DEFAULT 12 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_terms_values" CHECK ("job_terms"."notice_days" between 1 and 365 and "job_terms"."penalty_fils" >= 0 and "job_terms"."penalty_cap_pct" between 0 and 100 and "job_terms"."retention_bps" between 0 and 2000 and "job_terms"."defects_months" between 0 and 60)
);
--> statement-breakpoint
ALTER TABLE "client_payments" ADD COLUMN "held_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "client_payments" ADD COLUMN "hold" integer;--> statement-breakpoint
ALTER TABLE "job_delays" ADD CONSTRAINT "job_delays_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_delays" ADD CONSTRAINT "job_delays_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_delays" ADD CONSTRAINT "job_delays_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_terms" ADD CONSTRAINT "job_terms_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_terms" ADD CONSTRAINT "job_terms_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_delays_no" ON "job_delays" USING btree ("lead_id","no");--> statement-breakpoint
CREATE UNIQUE INDEX "job_delays_auto" ON "job_delays" USING btree ("lead_id","auto_key");--> statement-breakpoint
CREATE INDEX "job_delays_studio" ON "job_delays" USING btree ("studio_id","status");