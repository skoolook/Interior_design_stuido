ALTER TABLE "leads" ADD COLUMN "segment" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "standard" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "budget_fils" bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "products_standard" ON "products" USING btree ("studio_id","category","standard") WHERE "products"."standard" is not null;