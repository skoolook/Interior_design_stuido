CREATE TABLE "bank_ties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"paid_kind" text NOT NULL,
	"paid_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bank_lines" DROP CONSTRAINT "bank_lines_one";--> statement-breakpoint
DROP INDEX "bank_lines_paid";--> statement-breakpoint
ALTER TABLE "bank_ties" ADD CONSTRAINT "bank_ties_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_ties" ADD CONSTRAINT "bank_ties_line_id_bank_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."bank_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_ties_paid" ON "bank_ties" USING btree ("studio_id","paid_kind","paid_id");--> statement-breakpoint
CREATE INDEX "bank_ties_line" ON "bank_ties" USING btree ("line_id");--> statement-breakpoint
INSERT INTO "bank_ties" ("studio_id", "line_id", "paid_kind", "paid_id") SELECT "studio_id", "id", "paid_kind", "paid_id" FROM "bank_lines" WHERE "paid_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_lines" DROP COLUMN "paid_kind";--> statement-breakpoint
ALTER TABLE "bank_lines" DROP COLUMN "paid_id";--> statement-breakpoint
ALTER TABLE "bank_lines" ADD CONSTRAINT "bank_lines_fils" CHECK ("bank_lines"."fils" <> 0);