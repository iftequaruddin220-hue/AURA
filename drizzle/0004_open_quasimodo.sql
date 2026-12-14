CREATE TABLE "ai_usage_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"month_key" text NOT NULL,
	"requests_count" integer DEFAULT 0 NOT NULL,
	"estimated_tokens" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
	"bucket_key" text NOT NULL,
	"window_start" timestamp NOT NULL,
	"request_count" integer DEFAULT 1 NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_usage_ledger" ADD CONSTRAINT "ai_usage_ledger_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_usage_workspace_month_unique" ON "ai_usage_ledger" USING btree ("workspace_id","month_key");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_limit_bucket_window_unique" ON "rate_limit_buckets" USING btree ("bucket_key","window_start");--> statement-breakpoint
CREATE INDEX "rate_limit_expires_idx" ON "rate_limit_buckets" USING btree ("expires_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.aura_current_uid() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_user_uid', true), '');
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.aura_has_workspace_access(target_ws_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN public.aura_current_uid() IS NULL OR target_ws_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = target_ws_id AND w.owner_uid = public.aura_current_uid()
    ) OR EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = target_ws_id AND wm.user_uid = public.aura_current_uid()
    )
  END;
$$;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aura_tenant_rls') THEN
    CREATE ROLE aura_tenant_rls NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  GRANT USAGE ON SCHEMA public TO aura_tenant_rls;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aura_tenant_rls;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO aura_tenant_rls;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;--> statement-breakpoint
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspace_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "datasets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dataset_chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dashboard_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "historical_baselines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "connectors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "saved_insights" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_usage_ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS aura_workspaces_tenant_policy ON "workspaces";--> statement-breakpoint
CREATE POLICY aura_workspaces_tenant_policy ON "workspaces"
  USING (owner_uid = public.aura_current_uid() OR public.aura_has_workspace_access(id))
  WITH CHECK (owner_uid = public.aura_current_uid());--> statement-breakpoint
DROP POLICY IF EXISTS aura_workspace_members_tenant_policy ON "workspace_members";--> statement-breakpoint
CREATE POLICY aura_workspace_members_tenant_policy ON "workspace_members"
  USING (user_uid = public.aura_current_uid() OR public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_datasets_tenant_policy ON "datasets";--> statement-breakpoint
CREATE POLICY aura_datasets_tenant_policy ON "datasets"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_dataset_chunks_tenant_policy ON "dataset_chunks";--> statement-breakpoint
CREATE POLICY aura_dataset_chunks_tenant_policy ON "dataset_chunks"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_dashboards_tenant_policy ON "dashboards";--> statement-breakpoint
CREATE POLICY aura_dashboards_tenant_policy ON "dashboards"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_dashboard_versions_tenant_policy ON "dashboard_versions";--> statement-breakpoint
CREATE POLICY aura_dashboard_versions_tenant_policy ON "dashboard_versions"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_jobs_tenant_policy ON "jobs";--> statement-breakpoint
CREATE POLICY aura_jobs_tenant_policy ON "jobs"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_invitations_tenant_policy ON "invitations";--> statement-breakpoint
CREATE POLICY aura_invitations_tenant_policy ON "invitations"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_baselines_tenant_policy ON "historical_baselines";--> statement-breakpoint
CREATE POLICY aura_baselines_tenant_policy ON "historical_baselines"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_connectors_tenant_policy ON "connectors";--> statement-breakpoint
CREATE POLICY aura_connectors_tenant_policy ON "connectors"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_saved_insights_tenant_policy ON "saved_insights";--> statement-breakpoint
CREATE POLICY aura_saved_insights_tenant_policy ON "saved_insights"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_audit_logs_select_policy ON "audit_logs";--> statement-breakpoint
CREATE POLICY aura_audit_logs_select_policy ON "audit_logs"
  FOR SELECT USING (workspace_id IS NOT NULL AND public.aura_has_workspace_access(workspace_id));--> statement-breakpoint
DROP POLICY IF EXISTS aura_audit_logs_insert_policy ON "audit_logs";--> statement-breakpoint
CREATE POLICY aura_audit_logs_insert_policy ON "audit_logs"
  FOR INSERT WITH CHECK (actor_uid = public.aura_current_uid() OR (workspace_id IS NOT NULL AND public.aura_has_workspace_access(workspace_id)));--> statement-breakpoint
DROP POLICY IF EXISTS aura_ai_usage_tenant_policy ON "ai_usage_ledger";--> statement-breakpoint
CREATE POLICY aura_ai_usage_tenant_policy ON "ai_usage_ledger"
  USING (public.aura_has_workspace_access(workspace_id))
  WITH CHECK (public.aura_has_workspace_access(workspace_id));