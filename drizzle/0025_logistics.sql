ALTER TYPE "public"."doc_kind" ADD VALUE 'trip';--> statement-breakpoint
ALTER TYPE "public"."doc_kind" ADD VALUE 'gp';--> statement-breakpoint
CREATE TABLE "gate_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"lead_id" uuid,
	"name" text NOT NULL,
	"expires_on" date,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"boxes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gate_passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"po_id" uuid,
	"trip_id" uuid,
	"key" text NOT NULL,
	"number" text NOT NULL,
	"direction" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"reason" text NOT NULL,
	"day" date NOT NULL,
	"back_on" date,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"driver_name" text,
	"driver_phone" text,
	"driver_id_no" text,
	"plate" text,
	"truck" text,
	"note" text,
	"sent_at" timestamp with time zone,
	"sent_to" text,
	"ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gate_rules" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"is_on" boolean DEFAULT true NOT NULL,
	"kind" text NOT NULL,
	"host" text,
	"host_email" text,
	"unit" text,
	"hours" text
);
--> statement-breakpoint
CREATE TABLE "hauls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"po_id" uuid,
	"trip_id" uuid,
	"key" text NOT NULL,
	"what" text NOT NULL,
	"title" text NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"from_name" text NOT NULL,
	"from_address" text,
	"from_phone" text,
	"to_name" text NOT NULL,
	"to_address" text,
	"to_phone" text,
	"site" text,
	"kg" integer DEFAULT 0 NOT NULL,
	"volume_tenths" integer DEFAULT 0 NOT NULL,
	"longest_cm" integer DEFAULT 0 NOT NULL,
	"sure" boolean DEFAULT true NOT NULL,
	"ready_on" date NOT NULL,
	"by_on" date,
	"picked_at" timestamp with time zone,
	"dropped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "move_rules" (
	"studio_id" uuid PRIMARY KEY NOT NULL,
	"yard" text,
	"factory" text,
	"auto_pass" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"number" text NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"truck_id" uuid,
	"fixed" boolean DEFAULT false NOT NULL,
	"plate" text,
	"driver_name" text,
	"driver_phone" text,
	"driver_id_no" text,
	"km" integer DEFAULT 0 NOT NULL,
	"saved_km" integer DEFAULT 0 NOT NULL,
	"token" text NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "trucks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"plate" text NOT NULL,
	"driver_name" text,
	"driver_phone" text,
	"driver_id_no" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "collect" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gate_papers" ADD CONSTRAINT "gate_papers_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_papers" ADD CONSTRAINT "gate_papers_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_passes" ADD CONSTRAINT "gate_passes_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_passes" ADD CONSTRAINT "gate_passes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_passes" ADD CONSTRAINT "gate_passes_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_passes" ADD CONSTRAINT "gate_passes_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_rules" ADD CONSTRAINT "gate_rules_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gate_rules" ADD CONSTRAINT "gate_rules_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hauls" ADD CONSTRAINT "hauls_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hauls" ADD CONSTRAINT "hauls_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hauls" ADD CONSTRAINT "hauls_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hauls" ADD CONSTRAINT "hauls_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "move_rules" ADD CONSTRAINT "move_rules_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_truck_id_trucks_id_fk" FOREIGN KEY ("truck_id") REFERENCES "public"."trucks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trucks" ADD CONSTRAINT "trucks_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gate_papers_studio" ON "gate_papers" USING btree ("studio_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "gate_passes_key" ON "gate_passes" USING btree ("studio_id","key");--> statement-breakpoint
CREATE INDEX "gate_passes_day" ON "gate_passes" USING btree ("studio_id","day");--> statement-breakpoint
CREATE INDEX "gate_passes_lead" ON "gate_passes" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "gate_rules_studio" ON "gate_rules" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "hauls_key" ON "hauls" USING btree ("studio_id","key");--> statement-breakpoint
CREATE INDEX "hauls_trip" ON "hauls" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "hauls_po" ON "hauls" USING btree ("po_id");--> statement-breakpoint
CREATE INDEX "trips_day" ON "trips" USING btree ("studio_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "trips_number" ON "trips" USING btree ("studio_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "trucks_plate" ON "trucks" USING btree ("studio_id","plate");