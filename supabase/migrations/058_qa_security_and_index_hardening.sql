-- ==============================================================================
-- 058_qa_security_and_index_hardening.sql
-- QA Remediation (BUG-QA-DB-01, BUG-QA-DB-02, BUG-QA-DB-03):
--   1. Enable RLS + AS RESTRICTIVE tenant_isolation + revoke direct client
--      access on internal counter tables (employee_code_counters, hr_ticket_counters).
--   2. Add AS RESTRICTIVE tenant_isolation on org_settings and org_memberships
--      (preserving cross-org self-membership SELECT for org switching while
--      strictly scoping org-admin/HR queries and all writes to current_org_id()).
--   3. Pin SET search_path = public on all 8 legacy SECURITY DEFINER functions
--      missing an explicit search_path.
--   4. Add organisation_id-leading indexes on all 24 unindexed tenant tables.
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Internal Counter Tables: Enable RLS, restrictive tenant policy, revoke DML
-- --------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'employee_code_counters') THEN
    ALTER TABLE public.employee_code_counters ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.employee_code_counters;
    CREATE POLICY tenant_isolation ON public.employee_code_counters
      AS RESTRICTIVE FOR ALL TO authenticated
      USING (organisation_id = public.current_org_id())
      WITH CHECK (organisation_id = public.current_org_id());
    REVOKE ALL ON public.employee_code_counters FROM PUBLIC, anon, authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hr_ticket_counters') THEN
    ALTER TABLE public.hr_ticket_counters ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.hr_ticket_counters;
    CREATE POLICY tenant_isolation ON public.hr_ticket_counters
      AS RESTRICTIVE FOR ALL TO authenticated
      USING (organisation_id = public.current_org_id())
      WITH CHECK (organisation_id = public.current_org_id());
    REVOKE ALL ON public.hr_ticket_counters FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 2. Restrictive Tenant Isolation on org_settings & org_memberships
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS tenant_isolation ON public.org_settings;
CREATE POLICY tenant_isolation ON public.org_settings
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id())
  WITH CHECK (organisation_id = public.current_org_id());

-- org_memberships: Users must be able to read their own membership rows across
-- organisations (to list/switch orgs), while HR/admin reads and all writes are
-- strictly isolated to current_org_id(). current_org_id() is SECURITY DEFINER
-- so RLS does not recurse during resolution.
DROP POLICY IF EXISTS tenant_isolation ON public.org_memberships;
DROP POLICY IF EXISTS tenant_isolation_read ON public.org_memberships;
DROP POLICY IF EXISTS tenant_isolation_write ON public.org_memberships;
CREATE POLICY tenant_isolation_read ON public.org_memberships
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR organisation_id = public.current_org_id());
CREATE POLICY tenant_isolation_write ON public.org_memberships
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (organisation_id = public.current_org_id());
DROP POLICY IF EXISTS tenant_isolation_update ON public.org_memberships;
CREATE POLICY tenant_isolation_update ON public.org_memberships
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (organisation_id = public.current_org_id())
  WITH CHECK (organisation_id = public.current_org_id());
DROP POLICY IF EXISTS tenant_isolation_delete ON public.org_memberships;
CREATE POLICY tenant_isolation_delete ON public.org_memberships
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (organisation_id = public.current_org_id());

-- --------------------------------------------------------------------------
-- 3. Pin search_path = public on legacy SECURITY DEFINER functions (BUG-QA-DB-02)
-- --------------------------------------------------------------------------
ALTER FUNCTION public.enforce_leave_request_rules() SET search_path = public;
ALTER FUNCTION public.get_auth_user_dept() SET search_path = public;
ALTER FUNCTION public.get_auth_user_role() SET search_path = public;
ALTER FUNCTION public.get_auth_user_team() SET search_path = public;
ALTER FUNCTION public.is_meeting_participant(UUID) SET search_path = public;
ALTER FUNCTION public.is_partner_guest_contact(UUID) SET search_path = public;
ALTER FUNCTION public.is_project_member(UUID) SET search_path = public;
ALTER FUNCTION public.is_project_owner(UUID) SET search_path = public;

-- --------------------------------------------------------------------------
-- 4. Organisation-leading indexes on remaining 24 tenant tables (BUG-QA-DB-03)
-- --------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_doc_intel_extracted_fields_org ON public.doc_intel_extracted_fields (organisation_id);
CREATE INDEX IF NOT EXISTS idx_doc_intel_reviews_org ON public.doc_intel_reviews (organisation_id);
CREATE INDEX IF NOT EXISTS idx_doc_intel_validations_org ON public.doc_intel_validations (organisation_id);
CREATE INDEX IF NOT EXISTS idx_echo_messages_org ON public.echo_messages (organisation_id);
CREATE INDEX IF NOT EXISTS idx_integration_execution_logs_org ON public.integration_execution_logs (organisation_id);
CREATE INDEX IF NOT EXISTS idx_intel_anomaly_reviews_org ON public.intel_anomaly_reviews (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_assessment_attempts_org ON public.lms_assessment_attempts (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_assessments_org ON public.lms_assessments (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_courses_org ON public.lms_courses (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_enrollments_org ON public.lms_enrollments (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_learning_paths_org ON public.lms_learning_paths (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_lesson_progress_org ON public.lms_lesson_progress (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_lessons_org ON public.lms_lessons (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_modules_org ON public.lms_modules (organisation_id);
CREATE INDEX IF NOT EXISTS idx_lms_questions_org ON public.lms_questions (organisation_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_candidate_proofs_org ON public.onboarding_candidate_proofs (organisation_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_probation_reviews_org ON public.onboarding_probation_reviews (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_competency_assessments_org ON public.perf_competency_assessments (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_continuous_feedback_org ON public.perf_continuous_feedback (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_feedback_360_assignments_org ON public.perf_feedback_360_assignments (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_feedback_360_requests_org ON public.perf_feedback_360_requests (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_feedback_360_responses_org ON public.perf_feedback_360_responses (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_pips_org ON public.perf_pips (organisation_id);
CREATE INDEX IF NOT EXISTS idx_perf_review_templates_org ON public.perf_review_templates (organisation_id);

COMMIT;

NOTIFY pgrst, 'reload schema';
