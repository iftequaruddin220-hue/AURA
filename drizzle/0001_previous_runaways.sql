ALTER TABLE "dataset_chunks" ADD COLUMN "byte_size" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "dataset_chunks" ADD COLUMN "chunk_hash" text;--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "upload_state" text DEFAULT 'READY' NOT NULL;--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "expected_chunk_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "expected_row_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "expected_byte_size" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "checksum" text;--> statement-breakpoint
CREATE INDEX "audit_logs_workspace_created_idx" ON "audit_logs" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "connectors_workspace_created_idx" ON "connectors" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "dashboards_workspace_updated_idx" ON "dashboards" USING btree ("workspace_id","updated_at");--> statement-breakpoint
CREATE INDEX "datasets_workspace_updated_idx" ON "datasets" USING btree ("workspace_id","updated_at");--> statement-breakpoint
CREATE INDEX "baselines_workspace_captured_idx" ON "historical_baselines" USING btree ("workspace_id","captured_at");--> statement-breakpoint
CREATE INDEX "invitations_workspace_created_idx" ON "invitations" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "jobs_workspace_created_idx" ON "jobs" USING btree ("workspace_id","created_at");