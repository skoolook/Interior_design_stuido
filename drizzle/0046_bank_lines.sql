CREATE TABLE "bank_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"day" date NOT NULL,
	"text" text NOT NULL,
	"fils" bigint NOT NULL,
	"key" text NOT NULL,
	"paid_kind" text,
	"paid_id" uuid,
	"label" text,
	"done_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_lines_one" CHECK ("bank_lines"."fils" <> 0 and ("bank_lines"."paid_kind" is null) = ("bank_lines"."paid_id" is null) and ("bank_lines"."paid_id" is null or "bank_lines"."label" is null))
);
--> statement-breakpoint
ALTER TABLE "bank_lines" ADD CONSTRAINT "bank_lines_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_key" ON "bank_lines" USING btree ("studio_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_paid" ON "bank_lines" USING btree ("studio_id","paid_kind","paid_id");--> statement-breakpoint
CREATE INDEX "bank_lines_day" ON "bank_lines" USING btree ("studio_id","day");