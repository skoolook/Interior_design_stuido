CREATE INDEX "activities_studio" ON "activities" USING btree ("studio_id","created_at");--> statement-breakpoint
CREATE INDEX "clients_studio" ON "clients" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "memberships_studio" ON "memberships" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "notifications_studio" ON "notifications" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "photos_studio" ON "photos" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "po_files_studio" ON "po_files" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "procurement_events_studio" ON "procurement_events" USING btree ("studio_id","created_at");--> statement-breakpoint
CREATE INDEX "procurement_items_studio" ON "procurement_items" USING btree ("studio_id");--> statement-breakpoint
CREATE INDEX "supplier_questions_studio" ON "supplier_questions" USING btree ("studio_id","created_at");