CREATE TABLE "supplier_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"trades" "trade"[] DEFAULT '{}' NOT NULL,
	"lang" text DEFAULT 'en' NOT NULL,
	"whatsapp" boolean DEFAULT false NOT NULL,
	"away_until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD COLUMN "person_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD COLUMN "person_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD COLUMN "file_type" text;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD COLUMN "file" "bytea";--> statement-breakpoint
ALTER TABLE "supplier_people" ADD CONSTRAINT "supplier_people_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_people" ADD CONSTRAINT "supplier_people_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_people_supplier" ON "supplier_people" USING btree ("supplier_id");--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD CONSTRAINT "supplier_messages_person_id_supplier_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."supplier_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_replies" ADD CONSTRAINT "supplier_replies_person_id_supplier_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."supplier_people"("id") ON DELETE set null ON UPDATE no action;