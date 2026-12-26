CREATE TABLE "auto_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"dept" text NOT NULL,
	"key" text NOT NULL,
	"say" text NOT NULL,
	"href" text NOT NULL,
	"by_id" uuid,
	"problem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "department_rules" (
	"studio_id" uuid NOT NULL,
	"dept" text NOT NULL,
	"is_closed" boolean DEFAULT false NOT NULL,
	"cover_id" uuid,
	"is_auto" boolean DEFAULT false NOT NULL,
	"set_by_id" uuid,
	CONSTRAINT "department_rules_studio_id_dept_pk" PRIMARY KEY("studio_id","dept")
);
--> statement-breakpoint
ALTER TABLE "auto_runs" ADD CONSTRAINT "auto_runs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auto_runs" ADD CONSTRAINT "auto_runs_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_rules" ADD CONSTRAINT "department_rules_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_rules" ADD CONSTRAINT "department_rules_cover_id_users_id_fk" FOREIGN KEY ("cover_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_rules" ADD CONSTRAINT "department_rules_set_by_id_users_id_fk" FOREIGN KEY ("set_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auto_runs_key" ON "auto_runs" USING btree ("studio_id","key");--> statement-breakpoint
CREATE INDEX "auto_runs_time" ON "auto_runs" USING btree ("studio_id","created_at");