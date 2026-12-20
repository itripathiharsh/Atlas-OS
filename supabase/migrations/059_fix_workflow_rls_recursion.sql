-- ==============================================================================
-- 059_fix_workflow_rls_recursion.sql
-- Fixes BUG-QA-07 (P1): Mutual RLS policy recursion (42P17) between
-- public.workflow_instances (wf_instances_read -> EXISTS workflow_step_actions)
-- and public.workflow_step_actions (wf_step_actions_read -> EXISTS workflow_instances),
-- which broke GET /rest/v1/workflow_instances and /rest/v1/workflow_step_actions
-- on the /approvals screen.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.is_workflow_step_participant(p_instance_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workflow_step_actions sa
    WHERE sa.instance_id = p_instance_id
      AND sa.organisation_id = public.current_org_id()
      AND (sa.assigned_approver_id = auth.uid() OR sa.actor_id = auth.uid())
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_workflow_requester(p_instance_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workflow_instances wi
    WHERE wi.id = p_instance_id
      AND wi.organisation_id = public.current_org_id()
      AND wi.requester_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.is_workflow_step_participant(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_workflow_requester(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workflow_step_participant(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workflow_requester(UUID) TO authenticated;

DROP POLICY IF EXISTS wf_instances_read ON public.workflow_instances;
CREATE POLICY wf_instances_read ON public.workflow_instances FOR SELECT TO authenticated
  USING (
    requester_id = auth.uid()
    OR public.is_hr()
    OR public.is_ceo_or_admin()
    OR public.is_workflow_step_participant(workflow_instances.id)
  );

DROP POLICY IF EXISTS wf_step_actions_read ON public.workflow_step_actions;
CREATE POLICY wf_step_actions_read ON public.workflow_step_actions FOR SELECT TO authenticated
  USING (
    assigned_approver_id = auth.uid()
    OR actor_id = auth.uid()
    OR public.is_hr()
    OR public.is_ceo_or_admin()
    OR public.is_workflow_requester(workflow_step_actions.instance_id)
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
