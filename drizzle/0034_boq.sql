CREATE TABLE "boq_rates" (
	"studio_id" uuid NOT NULL,
	"key" text NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "boq_rates_studio_id_key_pk" PRIMARY KEY("studio_id","key")
);
--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN "boq_key" text;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "boq" jsonb;--> statement-breakpoint
ALTER TABLE "boq_rates" ADD CONSTRAINT "boq_rates_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boq_rates" ADD CONSTRAINT "boq_rates_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boq_rates_product" ON "boq_rates" USING btree ("product_id");