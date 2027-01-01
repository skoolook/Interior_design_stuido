CREATE TABLE "safety_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"token" text NOT NULL,
	"people" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "safety_packs_lead_id_unique" UNIQUE("lead_id"),
	CONSTRAINT "safety_packs_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "safety_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"pack_id" uuid NOT NULL,
	"work" text NOT NULL,
	"body" jsonb NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"approved_at" timestamp with time zone,
	"approved_by" text,
	"briefings" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "safety_packs" ADD CONSTRAINT "safety_packs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_packs" ADD CONSTRAINT "safety_packs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_papers" ADD CONSTRAINT "safety_papers_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_papers" ADD CONSTRAINT "safety_papers_pack_id_safety_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."safety_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "safety_packs_studio" ON "safety_packs" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "safety_papers_work" ON "safety_papers" USING btree ("pack_id","work");--> statement-breakpoint
CREATE INDEX "safety_papers_studio" ON "safety_papers" USING btree ("studio_id");