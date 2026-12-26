CREATE TABLE "commission_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"amount_fils" bigint NOT NULL,
	"note" text,
	"by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_payments_amount" CHECK ("commission_payments"."amount_fils" > 0)
);
--> statement-breakpoint
CREATE TABLE "listing_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"category" text NOT NULL,
	"spec" text,
	"description" text,
	"unit" text NOT NULL,
	"price_fils" bigint NOT NULL,
	"width_mm" integer,
	"depth_mm" integer,
	"height_mm" integer,
	"shape" text,
	"image_url" text,
	"stock" numeric(14, 3),
	"lead_days" integer DEFAULT 3 NOT NULL,
	"min_qty" numeric(14, 3) DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'live' NOT NULL,
	"status_note" text,
	"sold" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search" text GENERATED ALWAYS AS (lower(name || ' ' || code || ' ' || coalesce(brand, '') || ' ' || category)) STORED,
	CONSTRAINT "listings_values" CHECK ("listings"."price_fils" > 0 and ("listings"."stock" is null or "listings"."stock" >= 0) and "listings"."min_qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "market_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"by" text NOT NULL,
	"message" boolean DEFAULT false NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"listing_id" uuid,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"price_fils" bigint NOT NULL,
	"reserved" boolean DEFAULT false NOT NULL,
	CONSTRAINT "market_order_lines_qty" CHECK ("market_order_lines"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "market_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "market_orders_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1),
	"shop_id" uuid NOT NULL,
	"basket_id" uuid NOT NULL,
	"token" text NOT NULL,
	"buyer_id" uuid,
	"studio_id" uuid,
	"buyer_name" text NOT NULL,
	"buyer_phone" text NOT NULL,
	"buyer_email" text,
	"buyer_trn" text,
	"area" text NOT NULL,
	"address" text NOT NULL,
	"note" text,
	"pay_by" text NOT NULL,
	"status" text DEFAULT 'placed' NOT NULL,
	"status_note" text,
	"promised_on" date,
	"items_fils" bigint NOT NULL,
	"delivery_fils" bigint NOT NULL,
	"total_fils" bigint NOT NULL,
	"vat_fils" bigint NOT NULL,
	"commission_fils" bigint NOT NULL,
	"paid_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_orders_number_unique" UNIQUE("number"),
	CONSTRAINT "market_orders_total" CHECK ("market_orders"."total_fils" = "market_orders"."items_fils" + "market_orders"."delivery_fils")
);
--> statement-breakpoint
CREATE TABLE "market_reviews" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"shop_id" uuid NOT NULL,
	"stars" integer NOT NULL,
	"body" text,
	"reply" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_reviews_stars" CHECK ("market_reviews"."stars" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "shops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"about" text,
	"brand_color" text DEFAULT '#1d1d1f' NOT NULL,
	"contact_name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"licence_no" text NOT NULL,
	"licence_expiry" date NOT NULL,
	"trn" text,
	"areas" text[] NOT NULL,
	"pay_by" text[] NOT NULL,
	"bank_details" text,
	"delivery_fils" bigint DEFAULT 0 NOT NULL,
	"free_from_fils" bigint,
	"min_order_fils" bigint DEFAULT 0 NOT NULL,
	"returns_note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_note" text,
	"commission_bp" integer DEFAULT 1000 NOT NULL,
	"sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shops_slug_unique" UNIQUE("slug"),
	CONSTRAINT "shops_values" CHECK ("shops"."commission_bp" between 0 and 5000 and "shops"."delivery_fils" >= 0 and "shops"."min_order_fils" >= 0)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "listing_id" uuid;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_events" ADD CONSTRAINT "market_events_order_id_market_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."market_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_order_lines" ADD CONSTRAINT "market_order_lines_order_id_market_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."market_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_order_lines" ADD CONSTRAINT "market_order_lines_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_orders" ADD CONSTRAINT "market_orders_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_orders" ADD CONSTRAINT "market_orders_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_orders" ADD CONSTRAINT "market_orders_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_reviews" ADD CONSTRAINT "market_reviews_order_id_market_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."market_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_reviews" ADD CONSTRAINT "market_reviews_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shops" ADD CONSTRAINT "shops_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commission_payments_shop" ON "commission_payments" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "listing_photos_listing" ON "listing_photos" USING btree ("listing_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "listings_code" ON "listings" USING btree ("shop_id","code");--> statement-breakpoint
CREATE INDEX "listings_category" ON "listings" USING btree ("category","price_fils") WHERE "listings"."status" = 'live';--> statement-breakpoint
CREATE INDEX "listings_search" ON "listings" USING gin ("search" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "market_events_order" ON "market_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "market_order_lines_order" ON "market_order_lines" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "market_order_lines_listing" ON "market_order_lines" USING btree ("listing_id");--> statement-breakpoint
CREATE UNIQUE INDEX "market_orders_basket" ON "market_orders" USING btree ("basket_id","shop_id");--> statement-breakpoint
CREATE INDEX "market_orders_token" ON "market_orders" USING btree ("token");--> statement-breakpoint
CREATE INDEX "market_orders_shop" ON "market_orders" USING btree ("shop_id","status","created_at");--> statement-breakpoint
CREATE INDEX "market_orders_buyer" ON "market_orders" USING btree ("buyer_id","created_at");--> statement-breakpoint
CREATE INDEX "market_reviews_shop" ON "market_reviews" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "shops_owner" ON "shops" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "shops_live" ON "shops" USING btree ("sample","status");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_listing" ON "products" USING btree ("listing_id") WHERE "products"."listing_id" is not null;