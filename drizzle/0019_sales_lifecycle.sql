CREATE TABLE "allies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"person" text,
	"phone" text,
	"email" text,
	"places" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'idea' NOT NULL,
	"reward_bps" integer DEFAULT 0 NOT NULL,
	"reward_aed" integer DEFAULT 0 NOT NULL,
	"listed_until" date,
	"owner_id" uuid,
	"next_on" date,
	"note" text,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allies_token_unique" UNIQUE("token"),
	CONSTRAINT "allies_reward" CHECK ("allies"."reward_bps" between 0 and 2000 and "allies"."reward_aed" >= 0)
);
--> statement-breakpoint
CREATE TABLE "client_reviews" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"stars" integer NOT NULL,
	"body" text,
	"name" text NOT NULL,
	"may_show" boolean DEFAULT false NOT NULL,
	"token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_reviews_token_unique" UNIQUE("token"),
	CONSTRAINT "client_reviews_stars" CHECK ("client_reviews"."stars" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"ally_id" uuid,
	"friend_id" uuid,
	"to_name" text NOT NULL,
	"amount_fils" bigint NOT NULL,
	"paid_on" date,
	"paid_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rewards_amount" CHECK ("rewards"."amount_fils" > 0)
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "close_on" date;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "handover" jsonb;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "referred_by_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ally_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "commission_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "friend_reward_aed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_settings" ADD COLUMN "friend_gift" text;--> statement-breakpoint
ALTER TABLE "allies" ADD CONSTRAINT "allies_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allies" ADD CONSTRAINT "allies_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_reviews" ADD CONSTRAINT "client_reviews_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_reviews" ADD CONSTRAINT "client_reviews_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_ally_id_allies_id_fk" FOREIGN KEY ("ally_id") REFERENCES "public"."allies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_friend_id_leads_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "allies_studio" ON "allies" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "client_reviews_studio" ON "client_reviews" USING btree ("studio_id","created_at");--> statement-breakpoint
CREATE INDEX "rewards_studio" ON "rewards" USING btree ("studio_id");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_referred_by_id_leads_id_fk" FOREIGN KEY ("referred_by_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_ally_id_allies_id_fk" FOREIGN KEY ("ally_id") REFERENCES "public"."allies"("id") ON DELETE set null ON UPDATE no action;