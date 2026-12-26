CREATE TABLE "design_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"token" text NOT NULL,
	"target_fils" bigint,
	"options" jsonb NOT NULL,
	"note" text,
	"shared_at" timestamp with time zone,
	"viewed_at" timestamp with time zone,
	"chosen" text,
	"chosen_at" timestamp with time zone,
	"chosen_by" text,
	"comment" text,
	"created_by_id" uuid,
	"made_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_sets_lead_id_unique" UNIQUE("lead_id"),
	CONSTRAINT "design_sets_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "quote_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"user_id" uuid,
	"from_client" boolean NOT NULL,
	"name" text NOT NULL,
	"about" text,
	"body" text,
	"offer_fils" bigint,
	"from_fils" bigint,
	"offer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quote_messages_offer" CHECK (("quote_messages"."offer_fils" is null) = ("quote_messages"."offer" is null) and ("quote_messages"."offer_fils" is null or "quote_messages"."offer_fils" > 0))
);
--> statement-breakpoint
CREATE TABLE "survey_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"room_id" uuid,
	"slot" text NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "survey_rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"w" integer,
	"d" integer,
	"h" integer,
	"w2" integer,
	"d2" integer,
	"h2" integer,
	"doors" integer,
	"windows" integer,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"surveyor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	"done_by_id" uuid,
	CONSTRAINT "surveys_lead_id_unique" UNIQUE("lead_id")
);
--> statement-breakpoint
ALTER TABLE "site_changes" DROP CONSTRAINT "site_changes_values";--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN "chosen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "off_fils" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "risk_pct" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lang" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "intro" text;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "exclusions" text;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "weeks" integer;--> statement-breakpoint
ALTER TABLE "design_sets" ADD CONSTRAINT "design_sets_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_sets" ADD CONSTRAINT "design_sets_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_sets" ADD CONSTRAINT "design_sets_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_room_id_survey_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."survey_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_rooms" ADD CONSTRAINT "survey_rooms_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_surveyor_id_users_id_fk" FOREIGN KEY ("surveyor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_done_by_id_users_id_fk" FOREIGN KEY ("done_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_sets_studio" ON "design_sets" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "quote_messages_quote" ON "quote_messages" USING btree ("quotation_id","created_at");--> statement-breakpoint
CREATE INDEX "quote_messages_studio" ON "quote_messages" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_photos_slot" ON "survey_photos" USING btree ("survey_id",coalesce("room_id", '00000000-0000-0000-0000-000000000000'::uuid),"slot");--> statement-breakpoint
CREATE INDEX "survey_photos_room" ON "survey_photos" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "survey_photos_studio" ON "survey_photos" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "survey_rooms_survey" ON "survey_rooms" USING btree ("survey_id","position");--> statement-breakpoint
CREATE INDEX "surveys_studio" ON "surveys" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "leads_client" ON "leads" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "materials_supplier" ON "materials" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "quotation_lines_product" ON "quotation_lines" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "stock_moves_lead" ON "stock_moves" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "tasks_quotation" ON "tasks" USING btree ("quotation_id");--> statement-breakpoint
ALTER TABLE "site_changes" ADD CONSTRAINT "site_changes_values" CHECK (("site_changes"."net_fils" >= 0 and "site_changes"."vat_fils" >= 0 and "site_changes"."cost_fils" >= 0 or "site_changes"."net_fils" < 0 and "site_changes"."vat_fils" <= 0 and "site_changes"."cost_fils" <= 0) and "site_changes"."extra_days" >= 0 and "site_changes"."status" in ('draft', 'sent', 'approved', 'declined'));