ALTER TABLE "studios" ALTER COLUMN "brand_color" SET DEFAULT '#ab4727';--> statement-breakpoint
-- Black was only the default, nobody chose it.
UPDATE "studios" SET "brand_color" = '#ab4727' WHERE "brand_color" = '#1d1d1f';
