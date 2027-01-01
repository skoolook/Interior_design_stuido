CREATE TYPE "public"."approval_status" AS ENUM('todo', 'preparing', 'submitted', 'changes', 'approved', 'not_needed');--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"stage" text NOT NULL,
	"name" text NOT NULL,
	"authority" text NOT NULL,
	"status" "approval_status" DEFAULT 'todo' NOT NULL,
	"docs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference" text,
	"submitted_on" date,
	"approved_on" date,
	"expires_on" date,
	"note" text,
	"assignee_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "design_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"lead_id" uuid,
	"product_id" uuid,
	"approval_id" uuid,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_files_owner" CHECK (("design_files"."lead_id" is null) <> ("design_files"."product_id" is null))
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_approval_id_approvals_id_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."approvals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approvals_lead" ON "approvals" USING btree ("lead_id","position");--> statement-breakpoint
CREATE INDEX "approvals_studio" ON "approvals" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "design_files_lead" ON "design_files" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "design_files_product" ON "design_files" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "design_files_studio" ON "design_files" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "design_files_approval" ON "design_files" USING btree ("approval_id");