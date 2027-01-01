CREATE TABLE "assistant_use" (
	"day" date NOT NULL,
	"key" text NOT NULL,
	"micro" bigint DEFAULT 0 NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "assistant_use_day_key_pk" PRIMARY KEY("day","key")
);
--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "use_claude" boolean DEFAULT false NOT NULL;