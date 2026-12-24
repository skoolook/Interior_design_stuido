CREATE TYPE "public"."doc_kind" AS ENUM('rfq', 'po', 'grn');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('pending', 'approved', 'paid', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."po_progress" AS ENUM('not_started', 'in_production', 'ready', 'shipped', 'customs', 'out_for_delivery');--> statement-breakpoint
CREATE TYPE "public"."po_status" AS ENUM('draft', 'pending_approval', 'approved', 'sent', 'acknowledged', 'closed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."quote_status" AS ENUM('invited', 'quoted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."rfq_status" AS ENUM('open', 'awarded', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."supplier_status" AS ENUM('active', 'on_hold', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."trade" AS ENUM('demolition', 'partitions', 'ceilings', 'flooring', 'joinery', 'painting', 'mep', 'lighting', 'sanitary', 'stone_tile', 'glass_metal', 'furniture', 'soft_furnishings', 'appliances', 'other');--> statement-breakpoint
CREATE TABLE "doc_counters" (
	"studio_id" uuid NOT NULL,
	"kind" "doc_kind" NOT NULL,
	"last" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "doc_counters_studio_id_kind_pk" PRIMARY KEY("studio_id","kind")
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "po_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"po_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"spec" text,
	"unit" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"rate_fils" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "po_lines_qty" CHECK ("po_lines"."quantity" > 0),
	CONSTRAINT "po_lines_rate" CHECK ("po_lines"."rate_fils" >= 0)
);
--> statement-breakpoint
CREATE TABLE "procurement_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid,
	"rfq_id" uuid,
	"po_id" uuid,
	"user_id" uuid,
	"actor" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "procurement_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"room" text,
	"trade" "trade" DEFAULT 'other' NOT NULL,
	"name" text NOT NULL,
	"spec" text,
	"unit" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"wastage_pct" integer DEFAULT 0 NOT NULL,
	"budget_rate_fils" bigint,
	"required_on" date,
	"lead_time_days" integer,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "procurement_items_qty" CHECK ("procurement_items"."quantity" > 0),
	CONSTRAINT "procurement_items_wastage" CHECK ("procurement_items"."wastage_pct" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "procurement_projects" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"budget_fils" bigint DEFAULT 0 NOT NULL,
	"site_address" text,
	"site_contact" text,
	"site_contact_phone" text,
	"delivery_notes" text,
	"handover_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"rfq_id" uuid,
	"number" text NOT NULL,
	"status" "po_status" DEFAULT 'draft' NOT NULL,
	"progress" "po_progress" DEFAULT 'not_started' NOT NULL,
	"token" text NOT NULL,
	"subtotal_fils" bigint DEFAULT 0 NOT NULL,
	"discount_fils" bigint DEFAULT 0 NOT NULL,
	"delivery_fils" bigint DEFAULT 0 NOT NULL,
	"vat_pct" integer DEFAULT 5 NOT NULL,
	"net_fils" bigint DEFAULT 0 NOT NULL,
	"vat_fils" bigint DEFAULT 0 NOT NULL,
	"total_fils" bigint DEFAULT 0 NOT NULL,
	"advance_pct" integer DEFAULT 0 NOT NULL,
	"payment_terms" text,
	"delivery_address" text,
	"notes" text,
	"expected_on" date,
	"promised_on" date,
	"approval_reasons" text[] DEFAULT '{}' NOT NULL,
	"submitted_by_id" uuid,
	"approved_by_id" uuid,
	"approved_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" text,
	"close_reason" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_token_unique" UNIQUE("token"),
	CONSTRAINT "purchase_orders_net" CHECK ("purchase_orders"."net_fils" >= 0)
);
--> statement-breakpoint
CREATE TABLE "receipt_lines" (
	"receipt_id" uuid NOT NULL,
	"po_line_id" uuid NOT NULL,
	"accepted" numeric(14, 3) DEFAULT 0 NOT NULL,
	"rejected" numeric(14, 3) DEFAULT 0 NOT NULL,
	"reject_reason" text,
	CONSTRAINT "receipt_lines_receipt_id_po_line_id_pk" PRIMARY KEY("receipt_id","po_line_id"),
	CONSTRAINT "receipt_lines_qty" CHECK ("receipt_lines"."accepted" >= 0 and "receipt_lines"."rejected" >= 0)
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"po_id" uuid NOT NULL,
	"number" text NOT NULL,
	"received_on" date NOT NULL,
	"delivery_note_no" text,
	"note" text,
	"received_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rfq_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"name" text NOT NULL,
	"spec" text,
	"unit" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rfq_quote_lines" (
	"quote_id" uuid NOT NULL,
	"rfq_item_id" uuid NOT NULL,
	"rate_fils" bigint NOT NULL,
	"note" text,
	CONSTRAINT "rfq_quote_lines_quote_id_rfq_item_id_pk" PRIMARY KEY("quote_id","rfq_item_id"),
	CONSTRAINT "rfq_quote_lines_rate" CHECK ("rfq_quote_lines"."rate_fils" > 0)
);
--> statement-breakpoint
CREATE TABLE "rfq_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"token" text NOT NULL,
	"status" "quote_status" DEFAULT 'invited' NOT NULL,
	"viewed_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"delivery_fils" bigint DEFAULT 0 NOT NULL,
	"lead_time_days" integer,
	"valid_until" date,
	"payment_terms" text,
	"note" text,
	CONSTRAINT "rfq_quotes_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "rfqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"number" text NOT NULL,
	"title" text NOT NULL,
	"due_on" date NOT NULL,
	"notes" text,
	"status" "rfq_status" DEFAULT 'open' NOT NULL,
	"award_reason" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"po_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"invoice_no" text NOT NULL,
	"invoiced_on" date NOT NULL,
	"due_on" date,
	"net_fils" bigint NOT NULL,
	"vat_fils" bigint NOT NULL,
	"status" "invoice_status" DEFAULT 'pending' NOT NULL,
	"decision_reason" text,
	"decided_by_id" uuid,
	"paid_on" date,
	"payment_ref" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_invoices_amounts" CHECK ("supplier_invoices"."net_fils" > 0 and "supplier_invoices"."vat_fils" >= 0)
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"name" text NOT NULL,
	"trades" "trade"[] DEFAULT '{}' NOT NULL,
	"status" "supplier_status" DEFAULT 'active' NOT NULL,
	"contact_name" text,
	"email" text,
	"phone" text,
	"address" text,
	"country" text DEFAULT 'UAE' NOT NULL,
	"trn" text,
	"licence_no" text,
	"licence_expiry" date,
	"lead_time_days" integer,
	"payment_terms" text,
	"advance_pct" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_advance" CHECK ("suppliers"."advance_pct" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "po_approval_limit_aed" integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "min_quotes" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "trn" text;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "doc_counters" ADD CONSTRAINT "doc_counters_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "po_lines" ADD CONSTRAINT "po_lines_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "po_lines" ADD CONSTRAINT "po_lines_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_events" ADD CONSTRAINT "procurement_events_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_events" ADD CONSTRAINT "procurement_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_events" ADD CONSTRAINT "procurement_events_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_events" ADD CONSTRAINT "procurement_events_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_events" ADD CONSTRAINT "procurement_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD CONSTRAINT "procurement_items_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD CONSTRAINT "procurement_items_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD CONSTRAINT "procurement_items_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_projects" ADD CONSTRAINT "procurement_projects_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_projects" ADD CONSTRAINT "procurement_projects_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_submitted_by_id_users_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_po_line_id_po_lines_id_fk" FOREIGN KEY ("po_line_id") REFERENCES "public"."po_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_received_by_id_users_id_fk" FOREIGN KEY ("received_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_quote_lines" ADD CONSTRAINT "rfq_quote_lines_quote_id_rfq_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."rfq_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_quote_lines" ADD CONSTRAINT "rfq_quote_lines_rfq_item_id_rfq_items_id_fk" FOREIGN KEY ("rfq_item_id") REFERENCES "public"."rfq_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_lead_id_procurement_projects_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."procurement_projects"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "login_attempts_key" ON "login_attempts" USING btree ("key_hash","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "po_lines_unique" ON "po_lines" USING btree ("po_id","item_id");--> statement-breakpoint
CREATE INDEX "po_lines_item" ON "po_lines" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "procurement_events_lead" ON "procurement_events" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "procurement_events_po" ON "procurement_events" USING btree ("po_id","created_at");--> statement-breakpoint
CREATE INDEX "procurement_items_lead" ON "procurement_items" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "procurement_projects_studio" ON "procurement_projects" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_orders_studio_number" ON "purchase_orders" USING btree ("studio_id","number");--> statement-breakpoint
CREATE INDEX "purchase_orders_lead" ON "purchase_orders" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_supplier" ON "purchase_orders" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_studio_status" ON "purchase_orders" USING btree ("studio_id","status");--> statement-breakpoint
CREATE INDEX "receipt_lines_po_line" ON "receipt_lines" USING btree ("po_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_studio_number" ON "receipts" USING btree ("studio_id","number");--> statement-breakpoint
CREATE INDEX "receipts_po" ON "receipts" USING btree ("po_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_items_unique" ON "rfq_items" USING btree ("rfq_id","item_id");--> statement-breakpoint
CREATE INDEX "rfq_items_item" ON "rfq_items" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_quotes_unique" ON "rfq_quotes" USING btree ("rfq_id","supplier_id");--> statement-breakpoint
CREATE INDEX "rfq_quotes_supplier" ON "rfq_quotes" USING btree ("supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rfqs_studio_number" ON "rfqs" USING btree ("studio_id","number");--> statement-breakpoint
CREATE INDEX "rfqs_lead" ON "rfqs" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_invoices_unique" ON "supplier_invoices" USING btree ("supplier_id",lower("invoice_no")) WHERE "supplier_invoices"."status" <> 'rejected';--> statement-breakpoint
CREATE INDEX "supplier_invoices_po" ON "supplier_invoices" USING btree ("po_id");--> statement-breakpoint
CREATE INDEX "supplier_invoices_studio_status" ON "supplier_invoices" USING btree ("studio_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_studio_name" ON "suppliers" USING btree ("studio_id",lower("name"));--> statement-breakpoint
CREATE INDEX "activities_lead" ON "activities" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "leads_studio_stage" ON "leads" USING btree ("studio_id","stage");