CREATE TABLE "credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"number" text NOT NULL,
	"net_fils" bigint NOT NULL,
	"vat_fils" bigint NOT NULL,
	"reason" text NOT NULL,
	"made_on" date NOT NULL,
	"made_by_id" uuid,
	"token" text NOT NULL,
	"refund" boolean DEFAULT false NOT NULL,
	"refunded_on" date,
	"refund_ref" text,
	CONSTRAINT "credit_notes_token_unique" UNIQUE("token"),
	CONSTRAINT "credit_notes_amounts" CHECK ("credit_notes"."net_fils" > 0 and "credit_notes"."vat_fils" >= 0)
);
--> statement-breakpoint
ALTER TABLE "client_payments" ADD COLUMN "credit_net_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "client_payments" ADD COLUMN "credit_vat_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_payment_id_client_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."client_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_made_by_id_users_id_fk" FOREIGN KEY ("made_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_notes_payment" ON "credit_notes" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "credit_notes_lead" ON "credit_notes" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_notes_number" ON "credit_notes" USING btree ("studio_id","number");--> statement-breakpoint
ALTER TABLE "client_payments" ADD CONSTRAINT "client_payments_credit" CHECK ("client_payments"."credit_net_fils" between 0 and "client_payments"."net_fils" and "client_payments"."credit_vat_fils" between 0 and "client_payments"."vat_fils");