CREATE TABLE "final_accounts" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"total_fils" bigint NOT NULL,
	"status" text NOT NULL,
	"sent_at" timestamp (3) with time zone NOT NULL,
	"sent_by_id" uuid,
	"note" text,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	CONSTRAINT "final_accounts_status" CHECK ("final_accounts"."status" in ('sent', 'agreed', 'disputed'))
);
--> statement-breakpoint
ALTER TABLE "final_accounts" ADD CONSTRAINT "final_accounts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_accounts" ADD CONSTRAINT "final_accounts_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_accounts" ADD CONSTRAINT "final_accounts_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "final_accounts_studio" ON "final_accounts" USING btree ("studio_id","status");