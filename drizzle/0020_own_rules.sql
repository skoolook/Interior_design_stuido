CREATE TABLE "own_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"name" text NOT NULL,
	"trigger" jsonb NOT NULL,
	"only" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"is_on" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "own_runs" (
	"studio_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"occasion" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "own_runs_rule_id_lead_id_occasion_pk" PRIMARY KEY("rule_id","lead_id","occasion")
);
--> statement-breakpoint
ALTER TABLE "own_rules" ADD CONSTRAINT "own_rules_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_runs" ADD CONSTRAINT "own_runs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_runs" ADD CONSTRAINT "own_runs_rule_id_own_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."own_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_runs" ADD CONSTRAINT "own_runs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "own_rules_studio" ON "own_rules" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "own_runs_lead" ON "own_runs" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "own_runs_studio" ON "own_runs" USING btree ("studio_id","created_at");