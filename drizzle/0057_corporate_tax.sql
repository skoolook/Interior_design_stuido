CREATE TABLE "tax_years" (
	"studio_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"other_fils" bigint DEFAULT 0 NOT NULL,
	"relief" boolean DEFAULT false NOT NULL,
	"filed_on" date,
	CONSTRAINT "tax_years_studio_id_starts_on_pk" PRIMARY KEY("studio_id","starts_on")
);
--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "tax_year_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tax_years" ADD CONSTRAINT "tax_years_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;