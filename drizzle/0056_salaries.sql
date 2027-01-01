CREATE TABLE "pay_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"name" text NOT NULL,
	"job" text,
	"basic_fils" bigint NOT NULL,
	"allowance_fils" bigint NOT NULL,
	"days" integer NOT NULL,
	"month_days" integer NOT NULL,
	"hours_per_day" integer NOT NULL,
	"unpaid_halves" integer DEFAULT 0 NOT NULL,
	"overtime_minutes" integer DEFAULT 0 NOT NULL,
	"commission_fils" bigint DEFAULT 0 NOT NULL,
	"extra_fils" bigint DEFAULT 0 NOT NULL,
	"less_fils" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"net_fils" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pay_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"job" text,
	"joined_on" date NOT NULL,
	"left_on" date,
	"basic_fils" bigint NOT NULL,
	"allowance_fils" bigint DEFAULT 0 NOT NULL,
	"hours_per_day" integer DEFAULT 8 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pay_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"month" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"paid_on" date,
	"ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pay_lines" ADD CONSTRAINT "pay_lines_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_lines" ADD CONSTRAINT "pay_lines_run_id_pay_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."pay_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_lines" ADD CONSTRAINT "pay_lines_person_id_pay_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."pay_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_people" ADD CONSTRAINT "pay_people_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_people" ADD CONSTRAINT "pay_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_runs" ADD CONSTRAINT "pay_runs_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pay_lines_person" ON "pay_lines" USING btree ("run_id","person_id");--> statement-breakpoint
CREATE INDEX "pay_lines_studio" ON "pay_lines" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "pay_people_studio" ON "pay_people" USING btree ("studio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pay_people_user" ON "pay_people" USING btree ("studio_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pay_runs_month" ON "pay_runs" USING btree ("studio_id","month");