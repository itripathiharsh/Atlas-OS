-- ==============================================================================
-- 079_finance_pays.sql
-- Finance runs payroll and pays people. HR and admins see the same figures but do
-- not pay, unless the company has nobody in finance. Nobody handles their own pay
-- or claim, so HR or an admin looks after the finance person's.
-- Also: the people deciding a claim can open its bill and see the whole approval path.
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Who is finance, and who may pay
-- --------------------------------------------------------------------------
-- The Finance Admin role, or a company's own role that includes running payroll, for the whole company.
CREATE OR REPLACE FUNCTION public._finance_people(p_org UUID)
RETURNS SETOF UUID AS $$
  SELECT p.id
  FROM public.user_role_assignments ura
  JOIN public.roles r ON r.id = ura.role_id
  JOIN public.profiles p ON p.id = ura.user_id AND p.organisation_id = ura.organisation_id
  WHERE ura.organisation_id = p_org AND ura.scope_type = 'org' AND p.account_status = 'active' AND p.role <> 'guest'
    AND (r.code = 'finance_admin' OR (NOT r.is_system AND EXISTS (
      SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id AND rp.permission_code = 'payroll.process' AND rp.data_scope IN ('org', 'confidential'))))
  GROUP BY p.id
  ORDER BY MIN(ura.created_at), p.id;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public._finance_people(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_finance()
RETURNS BOOLEAN AS $$
  SELECT auth.uid() IS NOT NULL AND auth.uid() IN (SELECT public._finance_people(public.current_org_id()));
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- p_person is whose salary or claim it is. Leave it empty for a whole payroll run.
CREATE OR REPLACE FUNCTION public.can_pay(p_person UUID DEFAULT NULL)
RETURNS BOOLEAN AS $$
  SELECT (public.is_finance() AND p_person IS DISTINCT FROM auth.uid())
    OR (public.is_hr() AND NOT EXISTS (
      SELECT 1 FROM public._finance_people(public.current_org_id()) f(id) WHERE f.id IS DISTINCT FROM p_person));
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- What the pages need to know: may I pay, and who does it if not me.
CREATE OR REPLACE FUNCTION public.pay_rights()
RETURNS JSONB AS $$
  SELECT jsonb_build_object(
    'is_finance', public.is_finance(),
    'can_pay', public.can_pay(),
    'finance', CASE WHEN public.is_staff() THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) ORDER BY p.name)
      FROM public.profiles p WHERE p.id IN (SELECT public._finance_people(public.current_org_id()))), '[]'::jsonb) ELSE '[]'::jsonb END);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.is_finance(), public.can_pay(UUID), public.pay_rights() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_finance(), public.can_pay(UUID), public.pay_rights() TO authenticated, service_role;

-- --------------------------------------------------------------------------
-- 2. Payroll: finance and HR see it, only the payer changes it
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS payroll_runs_hr ON public.payroll_runs;
DROP POLICY IF EXISTS payroll_runs_ceo_read ON public.payroll_runs;
DROP POLICY IF EXISTS payroll_runs_read ON public.payroll_runs;
CREATE POLICY payroll_runs_read ON public.payroll_runs FOR SELECT TO authenticated
  USING ((SELECT public.is_hr()) OR (SELECT public.is_ceo_or_admin()) OR (SELECT public.is_finance()));
DROP POLICY IF EXISTS payroll_runs_pay ON public.payroll_runs;
CREATE POLICY payroll_runs_pay ON public.payroll_runs FOR ALL TO authenticated
  USING ((SELECT public.can_pay())) WITH CHECK ((SELECT public.can_pay()));

DROP POLICY IF EXISTS payslips_read ON public.payslips;
CREATE POLICY payslips_read ON public.payslips FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (SELECT public.is_hr()) OR (SELECT public.is_finance()));
DROP POLICY IF EXISTS payslips_hr_write ON public.payslips;
DROP POLICY IF EXISTS payslips_pay ON public.payslips;
CREATE POLICY payslips_pay ON public.payslips FOR ALL TO authenticated
  USING ((SELECT public.can_pay())) WITH CHECK ((SELECT public.can_pay()));

DROP POLICY IF EXISTS payroll_items_read ON public.payroll_run_items;
CREATE POLICY payroll_items_read ON public.payroll_run_items FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (SELECT public.is_hr()) OR (SELECT public.is_ceo_or_admin()) OR (SELECT public.is_finance()));
DROP POLICY IF EXISTS payroll_items_write ON public.payroll_run_items;
CREATE POLICY payroll_items_write ON public.payroll_run_items FOR ALL TO authenticated
  USING ((SELECT public.can_pay())) WITH CHECK ((SELECT public.can_pay()));

-- Salaries: whoever pays also sets them, but never their own.
DROP POLICY IF EXISTS emp_sal_write ON public.employee_salary_assignments;
CREATE POLICY emp_sal_write ON public.employee_salary_assignments FOR ALL TO authenticated
  USING (public.can_pay((SELECT e.profile_id FROM public.employees e WHERE e.id = employee_id)))
  WITH CHECK (public.can_pay((SELECT e.profile_id FROM public.employees e WHERE e.id = employee_id)));

-- Final settlements: HR can prepare one, the payer approves and pays it.
DROP POLICY IF EXISTS fnf_write ON public.fnf_settlements;
CREATE POLICY fnf_write ON public.fnf_settlements FOR ALL TO authenticated
  USING (public.can_pay((SELECT e.profile_id FROM public.employees e WHERE e.id = employee_id)) OR (public.is_hr() AND status = 'draft'))
  WITH CHECK (public.can_pay((SELECT e.profile_id FROM public.employees e WHERE e.id = employee_id)) OR (public.is_hr() AND status = 'draft'));

-- Paying people needs their employment record (code, joining date, status).
DROP POLICY IF EXISTS employees_finance_read ON public.employees;
CREATE POLICY employees_finance_read ON public.employees FOR SELECT TO authenticated USING ((SELECT public.is_finance()));

-- --------------------------------------------------------------------------
-- 3. Expense claims: only the payer records a payment
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS expenses_read ON public.expense_claims;
CREATE POLICY expenses_read ON public.expense_claims FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()) OR (SELECT public.is_finance()));
DROP POLICY IF EXISTS expenses_reimburse ON public.expense_claims;
CREATE POLICY expenses_reimburse ON public.expense_claims FOR UPDATE TO authenticated
  USING ((SELECT public.is_finance())) WITH CHECK ((SELECT public.is_finance()));

-- --------------------------------------------------------------------------
-- 4. The bill on a claim opens for the people deciding or paying it
-- --------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_expense_claims_receipt ON public.expense_claims (receipt_file_id) WHERE receipt_file_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_bill_for_me(p_file UUID)
RETURNS BOOLEAN AS $$
  SELECT public.is_active_user() AND EXISTS (
    SELECT 1 FROM public.expense_claims c
    JOIN public.files f ON f.id = c.receipt_file_id
    -- Their own upload only: a claim must not open somebody else's file.
    WHERE c.receipt_file_id = p_file AND c.organisation_id = public.current_org_id() AND f.owner_id = c.user_id
      AND (public.is_hr() OR public.is_finance()
        OR (public.is_manager_or_above() AND c.user_id IN (SELECT public.my_people()))
        OR (c.workflow_instance_id IS NOT NULL AND public.is_workflow_step_participant(c.workflow_instance_id)))
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.is_bill_for_me(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_bill_for_me(UUID) TO authenticated;

DROP POLICY IF EXISTS "Bills open for the people deciding the claim" ON public.files;
CREATE POLICY "Bills open for the people deciding the claim" ON public.files FOR SELECT TO authenticated
  USING (public.is_bill_for_me(id));
DROP POLICY IF EXISTS "Bills open for the people deciding the claim" ON storage.objects;
CREATE POLICY "Bills open for the people deciding the claim" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'atlas-files' AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = storage.objects.name AND public.is_bill_for_me(f.id)));

-- --------------------------------------------------------------------------
-- 5. Everyone deciding a request sees all its steps, not only their own
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS wf_step_actions_participants ON public.workflow_step_actions;
CREATE POLICY wf_step_actions_participants ON public.workflow_step_actions FOR SELECT TO authenticated
  USING (public.is_workflow_step_participant(instance_id));

-- --------------------------------------------------------------------------
-- 6. Payroll Intelligence data for finance
-- --------------------------------------------------------------------------
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['intel_anomalies', 'intel_anomaly_reviews', 'intel_rules_config', 'intel_budgets', 'intel_forecast_snapshots'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS intel_finance ON public.%I', v_t);
    EXECUTE format('CREATE POLICY intel_finance ON public.%I FOR %s TO authenticated USING (public.is_addon_enabled(''payroll_expense_intel'') AND (SELECT public.is_finance()))',
      v_t, CASE WHEN v_t IN ('intel_budgets', 'intel_forecast_snapshots') THEN 'ALL' ELSE 'SELECT' END);
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- 7. The same rule inside the functions that already exist
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.swap(p_fn REGPROCEDURE, p_old TEXT, p_new TEXT) RETURNS VOID AS $$
DECLARE v_def TEXT := replace(pg_get_functiondef(p_fn), chr(13), '');
BEGIN
  p_old := replace(p_old, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  IF position(p_new IN v_def) > 0 THEN RETURN; END IF;
  IF position(p_old IN v_def) = 0 THEN RAISE EXCEPTION '% is not the version this migration expects.', p_fn; END IF;
  EXECUTE replace(v_def, p_old, p_new);
END;
$$ LANGUAGE plpgsql;

SELECT pg_temp.swap('public.calculate_payroll_run(text, date, date, date, uuid)',
  $q$NOT (public.is_hr() OR public.has_permission('payroll.process')) THEN
    RAISE EXCEPTION 'Insufficient privileges to calculate payroll runs.';$q$,
  $q$NOT public.can_pay() THEN
    RAISE EXCEPTION 'Insufficient privileges to calculate payroll runs. Finance does this.';$q$);

SELECT pg_temp.swap('public.enforce_expense_claim_rules()',
  $q$NOT (public.is_hr() OR public.has_permission('expenses.reimburse')) THEN
      RAISE EXCEPTION 'Only HR or finance can mark an expense as paid.';
    END IF;
    IF acting_uid = OLD.user_id THEN RAISE EXCEPTION 'You cannot mark your own expense as paid.'; END IF;$q$,
  $q$acting_uid = OLD.user_id THEN RAISE EXCEPTION 'You cannot mark your own expense as paid.'; END IF;
    IF NOT public.can_pay(OLD.user_id) THEN
      RAISE EXCEPTION 'Only finance can mark an expense as paid.';
    END IF;$q$);

-- With somebody in finance, HR's yes no longer skips finance's step.
SELECT pg_temp.swap('public.enforce_expense_claim_rules()',
  $q$NOT public.is_hr() AND NOT public._is_workflow_decision($q$,
  $q$NOT (public.is_admin_or_super() OR (public.is_hr() AND public.can_pay(OLD.user_id))) AND NOT public._is_workflow_decision($q$);
SELECT pg_temp.swap('public.enforce_expense_claim_rules()',
  $q$NOT public.has_permission('expenses.reimburse') THEN$q$, $q$NOT public.is_finance() THEN$q$);

-- A finance person who has left must not be handed new claims.
SELECT pg_temp.swap('public.start_workflow(text, text, jsonb)',
  $q$SELECT ura.user_id INTO v_approver_id
      FROM public.user_role_assignments ura
      JOIN public.roles r ON r.id = ura.role_id
      WHERE ura.organisation_id = v_org AND r.code = 'finance_admin' AND ura.user_id <> v_uid
      LIMIT 1;$q$,
  $q$SELECT f.id INTO v_approver_id FROM public._finance_people(v_org) f(id) WHERE f.id <> v_uid LIMIT 1;$q$);

SELECT pg_temp.swap(f::regprocedure, 'public.is_hr() OR', 'public.is_finance() OR public.is_hr() OR')
FROM unnest(ARRAY[
  'public.run_payroll_expense_anomaly_scan', 'public.compare_payroll_periods', 'public.get_payroll_expense_intel_v2',
  'public.get_payroll_expense_intel_dashboard', 'public.review_intel_anomaly', 'public.review_intel_anomaly_v2',
  'public.update_intel_rules_config', 'public.save_intel_forecast_snapshot',
  'public.generate_tally_payroll_export', 'public.generate_tally_expense_export'
]) n(name) CROSS JOIN LATERAL (SELECT p.oid::regprocedure AS f FROM pg_proc p WHERE p.oid = name::regproc) x;

NOTIFY pgrst, 'reload schema';
COMMIT;
