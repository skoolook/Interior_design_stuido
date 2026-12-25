ALTER TABLE "job_questions" ADD COLUMN "approved_as" text;--> statement-breakpoint
ALTER TABLE "po_files" ADD COLUMN "receipt_id" uuid;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD COLUMN "instead" text;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD COLUMN "settled_on" date;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD COLUMN "question_id" uuid;--> statement-breakpoint
ALTER TABLE "po_files" ADD CONSTRAINT "po_files_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_question_id_job_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."job_questions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "po_files_receipt" ON "po_files" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_lines_question" ON "receipt_lines" USING btree ("question_id");--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_outcome" CHECK ("receipt_lines"."outcome" is null or ("receipt_lines"."instead" is not null and "receipt_lines"."outcome" in ('back', 'asked', 'taken')));