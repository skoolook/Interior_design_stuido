CREATE TABLE "supplier_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"po_id" uuid,
	"quote_id" uuid,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"way" text NOT NULL,
	"state" text DEFAULT 'ready' NOT NULL,
	"auto" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by_id" uuid,
	"wa_id" text,
	"read_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"po_id" uuid,
	"quote_id" uuid,
	"text" text NOT NULL,
	"wa_id" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_replies_wa_id_unique" UNIQUE("wa_id")
);
--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD COLUMN "terms_days" integer;--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD COLUMN "terms_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD COLUMN "terms_yes" boolean;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "lang" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "whatsapp" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_quote_id_rfq_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."rfq_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD CONSTRAINT "supplier_replies_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD CONSTRAINT "supplier_replies_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD CONSTRAINT "supplier_replies_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD CONSTRAINT "supplier_replies_quote_id_rfq_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."rfq_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_messages_key" ON "supplier_messages" USING btree ("studio_id","key");--> statement-breakpoint
CREATE INDEX "supplier_messages_supplier" ON "supplier_messages" USING btree ("supplier_id","created_at");--> statement-breakpoint
CREATE INDEX "supplier_messages_wa" ON "supplier_messages" USING btree ("wa_id");--> statement-breakpoint
CREATE INDEX "supplier_messages_po" ON "supplier_messages" USING btree ("po_id");--> statement-breakpoint
CREATE INDEX "supplier_replies_open" ON "supplier_replies" USING btree ("studio_id","created_at");