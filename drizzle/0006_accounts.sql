ALTER TABLE "studio_settings" ADD COLUMN "auto_approve_bills_aed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "code_materials" text DEFAULT '5000' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "code_input_vat" text DEFAULT '1300' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "code_payables" text DEFAULT '2000' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "code_bank" text DEFAULT '1000' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "accounts_key_hash" text;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "audit_cleared" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "audit_note" text;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "audited_by_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "audited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_audited_by_id_users_id_fk" FOREIGN KEY ("audited_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD CONSTRAINT "studio_settings_accounts_key_hash_unique" UNIQUE("accounts_key_hash");