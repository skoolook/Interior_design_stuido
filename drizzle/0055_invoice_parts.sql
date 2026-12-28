CREATE TABLE "client_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"fils" bigint NOT NULL,
	"received_on" date NOT NULL,
	"ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_payments" ADD COLUMN "received_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "client_receipts" ADD CONSTRAINT "client_receipts_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_receipts" ADD CONSTRAINT "client_receipts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_receipts" ADD CONSTRAINT "client_receipts_payment_id_client_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."client_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_receipts_payment" ON "client_receipts" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "client_receipts_day" ON "client_receipts" USING btree ("studio_id","received_on");