ALTER TABLE "procurement_items" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "counted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "asked_on" date;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "cost_fils" bigint;--> statement-breakpoint
ALTER TABLE "procurement_items" ADD CONSTRAINT "procurement_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "procurement_items_product" ON "procurement_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "stock_moves_item" ON "stock_moves" USING btree ("item_id");