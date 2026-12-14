CREATE OR REPLACE FUNCTION public.aura_current_invite_token_hash() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.invite_token_hash', true), '');
$$;--> statement-breakpoint
DO $$
BEGIN
  BEGIN
    CREATE ROLE aura_tenant_rls NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
  GRANT USAGE ON SCHEMA public TO aura_tenant_rls;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aura_tenant_rls;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO aura_tenant_rls;
  GRANT EXECUTE ON FUNCTION public.aura_current_uid() TO aura_tenant_rls;
  GRANT EXECUTE ON FUNCTION public.aura_has_workspace_access(text) TO aura_tenant_rls;
  GRANT EXECUTE ON FUNCTION public.aura_current_invite_token_hash() TO aura_tenant_rls;
  EXECUTE format('GRANT aura_tenant_rls TO %I', current_user);
END $$;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO aura_tenant_rls;--> statement-breakpoint
ALTER TABLE "workspaces" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspace_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "datasets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dataset_chunks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dashboards" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dashboard_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "historical_baselines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "connectors" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "saved_insights" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_usage_ledger" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS aura_invitations_tenant_policy ON "invitations";--> statement-breakpoint
CREATE POLICY aura_invitations_tenant_policy ON "invitations"
  USING (
    public.aura_has_workspace_access(workspace_id)
    OR (
      public.aura_current_invite_token_hash() IS NOT NULL
      AND token_hash = public.aura_current_invite_token_hash()
    )
  )
  WITH CHECK (
    public.aura_has_workspace_access(workspace_id)
    OR (
      public.aura_current_invite_token_hash() IS NOT NULL
      AND token_hash = public.aura_current_invite_token_hash()
    )
  );--> statement-breakpoint
DROP POLICY IF EXISTS aura_workspace_members_tenant_policy ON "workspace_members";--> statement-breakpoint
CREATE POLICY aura_workspace_members_tenant_policy ON "workspace_members"
  USING (user_uid = public.aura_current_uid() OR public.aura_has_workspace_access(workspace_id))
  WITH CHECK (
    public.aura_has_workspace_access(workspace_id)
    OR (
      user_uid = public.aura_current_uid()
      AND public.aura_current_invite_token_hash() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.invitations inv
        WHERE inv.workspace_id = workspace_members.workspace_id
          AND inv.token_hash = public.aura_current_invite_token_hash()
          AND inv.status = 'ACCEPTED'
      )
    )
  );--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.aura_cleanup_abandoned_uploads(cutoff_ts timestamp) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.datasets
  WHERE upload_state = 'UPLOADING' AND updated_at < cutoff_ts;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;