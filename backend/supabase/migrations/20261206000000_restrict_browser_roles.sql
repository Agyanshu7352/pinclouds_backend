-- The application authenticates sessions in Express and uses a server database role.
-- Limit this change to Pinclouds tables present in this installation.
BEGIN;
DO $$
DECLARE
  relation regclass;
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'audit_logs',
    'candidate_search_documents',
    'candidate_activity',
    'analytics_events',
    'billing_plan_versions',
    'billing_subscriptions',
    'privacy_requests',
    'security_incidents',
    'billing_entitlement_overrides',
    'billing_plans',
    'billing_usage_counters',
    'billing_webhook_events',
    'bulk_operations',
    'candidate_contact_events',
    'candidate_contacts',
    'candidate_cv_requests',
    'candidate_documents',
    'candidate_duplicate_candidates',
    'candidate_educations',
    'candidate_experiences',
    'candidate_identity_fingerprints',
    'candidate_list_items',
    'candidate_lists',
    'candidate_merge_records',
    'candidate_notes',
    'candidate_profiles',
    'candidate_reports',
    'candidate_skills',
    'candidates',
    'companies',
    'consent_records',
    'cv_access_logs',
    'cv_embeddings',
    'cvs',
    'daily_organization_metrics',
    'daily_platform_metrics',
    'daily_recruiter_metrics',
    'daily_search_metrics',
    'data_quality_issues',
    'email_verification_tokens',
    'export_jobs',
    'import_jobs',
    'import_records',
    'invitations',
    'jd_comparisons',
    'notification_emails',
    'notification_preferences',
    'notifications',
    'organization_memberships',
    'organizations',
    'outbox_events',
    'password_reset_tokens',
    'permissions',
    'platform_config',
    'processing_jobs',
    'recruiter_notes',
    'recruitment_records',
    'role_permissions',
    'roles',
    'saved_searches',
    'skill_categories',
    'skills',
    'system_metric_snapshots',
    'users'
  ] LOOP
    relation := to_regclass(format('public.%I', table_name));
    IF relation IS NOT NULL THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated', relation);
    END IF;
  END LOOP;
  IF to_regprocedure('public.current_user_role()') IS NOT NULL THEN
    ALTER FUNCTION public.current_user_role() SET search_path = pg_catalog, public, pg_temp;
  END IF;
  IF to_regprocedure('public.current_user_company_id()') IS NOT NULL THEN
    ALTER FUNCTION public.current_user_company_id() SET search_path = pg_catalog, public, pg_temp;
  END IF;
END $$;
COMMIT;
