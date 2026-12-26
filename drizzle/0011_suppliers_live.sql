CREATE TABLE "supplier_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"product_id" uuid,
	"material_id" uuid,
	"quantity" numeric(14, 3) NOT NULL,
	"asked_by_id" uuid,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "supplier_questions_one" CHECK (num_nonnulls("supplier_questions"."product_id", "supplier_questions"."material_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "materials" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "materials" ADD COLUMN "supplier_qty" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "materials" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "materials" ADD COLUMN "pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "supplier_status" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "supplier_qty" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "supplier_days" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "token" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD CONSTRAINT "supplier_questions_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD CONSTRAINT "supplier_questions_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD CONSTRAINT "supplier_questions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD CONSTRAINT "supplier_questions_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_questions" ADD CONSTRAINT "supplier_questions_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_questions_open" ON "supplier_questions" USING btree ("supplier_id","created_at") WHERE "supplier_questions"."answered_at" is null;--> statement-breakpoint
CREATE INDEX "supplier_questions_product" ON "supplier_questions" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "supplier_questions_material" ON "supplier_questions" USING btree ("material_id");--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_supplier" ON "products" USING btree ("supplier_id","name");--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_token_unique" UNIQUE("token");