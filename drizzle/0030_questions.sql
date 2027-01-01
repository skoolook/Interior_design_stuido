CREATE TABLE "job_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"no" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"item_id" uuid,
	"due_on" date NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"sent_at" timestamp (3) with time zone NOT NULL,
	"answer" text,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_questions_values" CHECK ("job_questions"."kind" in ('question', 'material') and "job_questions"."status" in ('sent', 'answered', 'approved', 'declined', 'withdrawn'))
);
--> statement-breakpoint
ALTER TABLE "site_photos" ADD COLUMN "question_id" uuid;--> statement-breakpoint
ALTER TABLE "snags" ADD COLUMN "room_id" uuid;--> statement-breakpoint
ALTER TABLE "snags" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "snags" ADD COLUMN "pin_x" integer;--> statement-breakpoint
ALTER TABLE "snags" ADD COLUMN "pin_y" integer;--> statement-breakpoint
ALTER TABLE "job_questions" ADD CONSTRAINT "job_questions_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_questions" ADD CONSTRAINT "job_questions_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_questions" ADD CONSTRAINT "job_questions_item_id_procurement_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."procurement_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_questions" ADD CONSTRAINT "job_questions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_questions_no" ON "job_questions" USING btree ("lead_id","no");--> statement-breakpoint
CREATE INDEX "job_questions_studio" ON "job_questions" USING btree ("studio_id","status");--> statement-breakpoint
CREATE INDEX "job_questions_item" ON "job_questions" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "site_photos" ADD CONSTRAINT "site_photos_question_id_job_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."job_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snags" ADD CONSTRAINT "snags_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_photos_question" ON "site_photos" USING btree ("question_id");