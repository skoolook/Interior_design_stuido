CREATE TABLE "message_texts" (
	"studio_id" uuid NOT NULL,
	"key" text NOT NULL,
	"lang" text NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "message_texts_studio_id_key_lang_pk" PRIMARY KEY("studio_id","key","lang")
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "visit_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "visit_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "enquiry_token" text;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "visit_days" integer[] DEFAULT '{1,2,3,4,5,6}' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "visit_from" integer DEFAULT 9 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "visit_to" integer DEFAULT 18 NOT NULL;--> statement-breakpoint
ALTER TABLE "message_texts" ADD CONSTRAINT "message_texts_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_visit_token_unique" UNIQUE("visit_token");--> statement-breakpoint
ALTER TABLE "studio_settings" ADD CONSTRAINT "studio_settings_enquiry_token_unique" UNIQUE("enquiry_token");