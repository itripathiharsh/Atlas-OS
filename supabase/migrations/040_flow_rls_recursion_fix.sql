-- ==============================================================================
-- 040_flow_rls_recursion_fix.sql
-- Breaks mutual RLS recursion between flow_executions <-> flow_execution_steps
-- using org-scoped SECURITY DEFINER STABLE membership helpers.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.is_flow_execution_initiator(p_exec_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.flow_executions e
    WHERE e.id = p_exec_id
      AND e.organisation_id = public.current_org_id()
      AND e.initiator_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_flow_execution_participant(p_exec_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.flow_execution_steps s
    WHERE s.execution_id = p_exec_id
      AND s.organisation_id = public.current_org_id()
      AND (s.assigned_approver_id = auth.uid() OR s.actor_id = auth.uid())
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

DROP POLICY IF EXISTS flow_exec_read ON public.flow_executions;
CREATE POLICY flow_exec_read ON public.flow_executions FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('atlas_flow') AND (
      initiator_id = auth.uid()
      OR public.is_hr()
      OR public.is_ceo_or_admin()
      OR public.is_flow_execution_participant(id)
    )
  );

DROP POLICY IF EXISTS flow_steps_read ON public.flow_execution_steps;
CREATE POLICY flow_steps_read ON public.flow_execution_steps FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('atlas_flow') AND (
      assigned_approver_id = auth.uid()
      OR actor_id = auth.uid()
      OR public.is_hr()
      OR public.is_ceo_or_admin()
      OR public.is_flow_execution_initiator(execution_id)
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
