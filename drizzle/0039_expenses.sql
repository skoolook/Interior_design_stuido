CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid,
	"by_id" uuid,
	"kind" text NOT NULL,
	"what" text NOT NULL,
	"paid_to" text,
	"spent_on" date NOT NULL,
	"net_fils" bigint NOT NULL,
	"vat_fils" bigint DEFAULT 0 NOT NULL,
	"own_pocket" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by_id" uuid,
	"reason" text,
	"repaid_on" date,
	"receipt_type" text,
	"receipt" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_values" CHECK ("expenses"."net_fils" > 0 and "expenses"."vat_fils" >= 0 and "expenses"."status" in ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "code_costs" text DEFAULT '5100' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_studio" ON "expenses" USING btree ("studio_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_lead" ON "expenses" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "expenses_by" ON "expenses" USING btree ("by_id");