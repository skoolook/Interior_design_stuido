CREATE TABLE "paper_asks" (
	"studio_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"asked_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_asks_product_id_kind_pk" PRIMARY KEY("product_id","kind")
);
--> statement-breakpoint
CREATE TABLE "submittals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"item_id" uuid,
	"product_id" uuid,
	"number" integer NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"spec" text,
	"maker" text,
	"place" text,
	"sent_to" text,
	"reference" text,
	"differs" text,
	"sample" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sent_on" date,
	"answered_on" date,
	"answer" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submittals_status" CHECK ("submittals"."status" in ('draft', 'sent', 'approved', 'noted', 'resubmit', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "design_files" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "design_files" ADD COLUMN "expires_on" date;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "price_until" date;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "offer_fils" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "offer_until" date;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD COLUMN "hold_until" date;--> statement-breakpoint
ALTER TABLE "paper_asks" ADD CONSTRAINT "paper_asks_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_asks" ADD CONSTRAINT "paper_asks_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_asks" ADD CONSTRAINT "paper_asks_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paper_asks_studio" ON "paper_asks" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submittals_number" ON "submittals" USING btree ("lead_id","number");--> statement-breakpoint
CREATE INDEX "submittals_studio" ON "submittals" USING btree ("studio_id","status");--> statement-breakpoint
CREATE INDEX "submittals_product" ON "submittals" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submittals_item" ON "submittals" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;