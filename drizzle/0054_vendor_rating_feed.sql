CREATE TABLE "listing_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"fils" bigint NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"uplift_pct" integer NOT NULL,
	"lead_days" integer NOT NULL,
	"poured_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_feeds_supplier_id_unique" UNIQUE("supplier_id"),
	CONSTRAINT "shop_feeds_uplift" CHECK ("shop_feeds"."uplift_pct" between 0 and 500)
);
--> statement-breakpoint
CREATE TABLE "supplier_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"day" date NOT NULL,
	"points" integer NOT NULL,
	"tier" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "materials" ADD COLUMN "supplier_price_fils" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "supplier_price_fils" bigint;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "vendor_weights" jsonb;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "prefer" boolean;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "prefer_why" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "prefer_by" text;--> statement-breakpoint
ALTER TABLE "listing_prices" ADD CONSTRAINT "listing_prices_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_feeds" ADD CONSTRAINT "shop_feeds_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_feeds" ADD CONSTRAINT "shop_feeds_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_ratings" ADD CONSTRAINT "supplier_ratings_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_ratings" ADD CONSTRAINT "supplier_ratings_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listing_prices_listing" ON "listing_prices" USING btree ("listing_id","at");--> statement-breakpoint
CREATE INDEX "shop_feeds_shop" ON "shop_feeds" USING btree ("shop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_ratings_day" ON "supplier_ratings" USING btree ("supplier_id","day");--> statement-breakpoint
INSERT INTO "listing_prices" ("listing_id", "fils", "at") SELECT "id", "price_fils", "updated_at" FROM "listings";