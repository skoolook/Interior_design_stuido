ALTER TYPE "public"."doc_kind" ADD VALUE 'inv';--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'sales_coordinator';--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'buyer';--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'accountant';--> statement-breakpoint
CREATE TABLE "automations" (
	"studio_id" uuid NOT NULL,
	"key" text NOT NULL,
	"is_on" boolean NOT NULL,
	"days" integer,
	CONSTRAINT "automations_studio_id_key_pk" PRIMARY KEY("studio_id","key")
);
--> statement-breakpoint
CREATE TABLE "client_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"net_fils" bigint NOT NULL,
	"vat_fils" bigint NOT NULL,
	"due_on" date NOT NULL,
	"invoice_no" text,
	"invoiced_on" date,
	"token" text NOT NULL,
	"paid_on" date,
	"payment_ref" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_payments_token_unique" UNIQUE("token"),
	CONSTRAINT "client_payments_amounts" CHECK ("client_payments"."net_fils" > 0 and "client_payments"."vat_fils" >= 0)
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "stage_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "leads" SET "stage_at" = coalesce("closed_at", "updated_at");--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "monthly_target_aed" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "auto_key" text;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_payments" ADD CONSTRAINT "client_payments_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_payments" ADD CONSTRAINT "client_payments_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_payments_lead" ON "client_payments" USING btree ("lead_id","position");--> statement-breakpoint
CREATE INDEX "client_payments_open" ON "client_payments" USING btree ("studio_id","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "client_payments_invoice" ON "client_payments" USING btree ("studio_id","invoice_no");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_auto" ON "tasks" USING btree ("studio_id","auto_key");