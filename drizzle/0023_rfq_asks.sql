CREATE TABLE "rfq_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"rfq_item_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"rate_fils" bigint NOT NULL,
	"target_fils" bigint NOT NULL,
	"answer_fils" bigint,
	"answered_at" timestamp with time zone,
	"asked_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rfq_asks_target" CHECK ("rfq_asks"."target_fils" > 0 and "rfq_asks"."target_fils" < "rfq_asks"."rate_fils")
);
--> statement-breakpoint
ALTER TABLE "rfq_asks" ADD CONSTRAINT "rfq_asks_quote_id_rfq_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."rfq_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_asks" ADD CONSTRAINT "rfq_asks_rfq_item_id_rfq_items_id_fk" FOREIGN KEY ("rfq_item_id") REFERENCES "public"."rfq_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_asks" ADD CONSTRAINT "rfq_asks_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_asks_round" ON "rfq_asks" USING btree ("quote_id","rfq_item_id","round");