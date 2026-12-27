-- ==============================================================================
-- 062_payroll_people_fixes.sql
--   * everyone with an account gets an employee record; exits reach payroll
--   * payroll: joiners and leavers part-paid, unpaid leave counted inside the month,
--     expenses paid once, one run per legal entity, new PF limit, 87A marginal relief
--   * marking a run paid settles its payslips and expenses together, then locks it
--   * HR can mark an approved expense paid
--   * every company gets its own statutory rules and defaults
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Employee records follow profiles
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._is_leaving(p_lifecycle TEXT)
RETURNS BOOLEAN AS $$
  SELECT COALESCE(p_lifecycle, '') IN ('notice_period', 'offboarding', 'exited', 'retired', 'terminated');
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION public.sync_employee_from_profile()
RETURNS TRIGGER AS $$
DECLARE
  v_last_day DATE;
  v_closed BOOLEAN;
  v_reopened BOOLEAN;
BEGIN
  IF NEW.role = 'guest' THEN RETURN NEW; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.employees WHERE profile_id = NEW.id) THEN
    IF NEW.account_status <> 'active' THEN RETURN NEW; END IF;
    INSERT INTO public.employees (
      organisation_id, profile_id, legal_entity_id, branch_id, department_id, team_id,
      designation_id, job_grade_id, position_id, manager_id, joining_date, work_location, lifecycle_status
    ) VALUES (
      NEW.organisation_id, NEW.id, NEW.legal_entity_id, NEW.branch_id, NEW.department_id, NEW.team_id,
      NEW.designation_id, NEW.job_grade_id, NEW.position_id, NEW.manager_id, NEW.joined_date, NEW.location,
      COALESCE(NEW.lifecycle_status, 'active')
    ) ON CONFLICT (profile_id) DO NOTHING;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN RETURN NEW; END IF;

  v_closed := (NEW.lifecycle_status = 'exited' AND OLD.lifecycle_status IS DISTINCT FROM 'exited')
    OR (NEW.account_status = 'deactivated' AND OLD.account_status IS DISTINCT FROM 'deactivated');
  v_reopened := (OLD.lifecycle_status = 'exited' AND NEW.lifecycle_status IS DISTINCT FROM 'exited')
    OR (OLD.account_status = 'deactivated' AND NEW.account_status = 'active' AND NOT public._is_leaving(NEW.lifecycle_status));
  IF v_closed THEN
    SELECT o.last_working_date INTO v_last_day FROM public.hr_offboarding o
    WHERE o.user_id = NEW.id ORDER BY o.created_at DESC LIMIT 1;
  END IF;

  -- Copy only what changed, so details kept only on the employee record are not overwritten.
  UPDATE public.employees e SET
    organisation_id = CASE WHEN NEW.organisation_id IS DISTINCT FROM OLD.organisation_id THEN NEW.organisation_id ELSE e.organisation_id END,
    legal_entity_id = CASE WHEN NEW.legal_entity_id IS DISTINCT FROM OLD.legal_entity_id THEN NEW.legal_entity_id ELSE e.legal_entity_id END,
    branch_id = CASE WHEN NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN NEW.branch_id ELSE e.branch_id END,
    department_id = CASE WHEN NEW.department_id IS DISTINCT FROM OLD.department_id THEN NEW.department_id ELSE e.department_id END,
    team_id = CASE WHEN NEW.team_id IS DISTINCT FROM OLD.team_id THEN NEW.team_id ELSE e.team_id END,
    designation_id = CASE WHEN NEW.designation_id IS DISTINCT FROM OLD.designation_id THEN NEW.designation_id ELSE e.designation_id END,
    manager_id = CASE WHEN NEW.manager_id IS DISTINCT FROM OLD.manager_id THEN NEW.manager_id ELSE e.manager_id END,
    joining_date = CASE WHEN NEW.joined_date IS DISTINCT FROM OLD.joined_date THEN NEW.joined_date ELSE e.joining_date END,
    lifecycle_status = CASE WHEN NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status THEN NEW.lifecycle_status ELSE e.lifecycle_status END,
    last_working_date = CASE
      WHEN v_reopened THEN NULL
      WHEN v_closed THEN COALESCE(v_last_day, e.last_working_date, CURRENT_DATE)
      ELSE e.last_working_date END,
    updated_at = NOW()
  WHERE e.profile_id = NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_sync_employee_from_profile ON public.profiles;
CREATE TRIGGER trg_sync_employee_from_profile
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_employee_from_profile();

-- The last working day set on an exit is the one payroll uses.
CREATE OR REPLACE FUNCTION public.sync_last_working_date()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.employees SET last_working_date = NEW.last_working_date, updated_at = NOW()
  WHERE profile_id = NEW.user_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_sync_last_working_date ON public.hr_offboarding;
CREATE TRIGGER trg_sync_last_working_date
  AFTER INSERT OR UPDATE OF last_working_date ON public.hr_offboarding
  FOR EACH ROW EXECUTE FUNCTION public.sync_last_working_date();

INSERT INTO public.employees (
  organisation_id, profile_id, legal_entity_id, branch_id, department_id, team_id,
  designation_id, job_grade_id, position_id, manager_id, joining_date, work_location, lifecycle_status
)
SELECT p.organisation_id, p.id, p.legal_entity_id, p.branch_id, p.department_id, p.team_id,
  p.designation_id, p.job_grade_id, p.position_id, p.manager_id, p.joined_date, p.location, COALESCE(p.lifecycle_status, 'active')
FROM public.profiles p
WHERE p.account_status = 'active' AND p.role <> 'guest'
ON CONFLICT (profile_id) DO NOTHING;

UPDATE public.employees e SET
  department_id = COALESCE(p.department_id, e.department_id),
  team_id = COALESCE(p.team_id, e.team_id),
  branch_id = COALESCE(p.branch_id, e.branch_id),
  legal_entity_id = COALESCE(p.legal_entity_id, e.legal_entity_id),
  designation_id = COALESCE(p.designation_id, e.designation_id),
  manager_id = COALESCE(p.manager_id, e.manager_id),
  joining_date = COALESCE(e.joining_date, p.joined_date),
  lifecycle_status = CASE WHEN p.lifecycle_status IN ('exited', 'offboarding') AND NOT public._is_leaving(e.lifecycle_status) THEN p.lifecycle_status ELSE e.lifecycle_status END
FROM public.profiles p WHERE p.id = e.profile_id;

UPDATE public.employees e SET last_working_date = o.last_working_date
FROM (SELECT DISTINCT ON (user_id) user_id, last_working_date FROM public.hr_offboarding ORDER BY user_id, created_at DESC) o
WHERE o.user_id = e.profile_id AND e.last_working_date IS NULL;

-- --------------------------------------------------------------------------
-- 2. Leave is counted in working days, by the server
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_leave_working_days()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.start_date <> OLD.start_date OR NEW.end_date <> OLD.end_date OR NEW.is_half_day IS DISTINCT FROM OLD.is_half_day THEN
    NEW.working_days_count := public.calculate_leave_working_days(NEW.user_id, NEW.start_date, NEW.end_date, COALESCE(NEW.is_half_day, FALSE), TRUE, TRUE, FALSE);
  ELSIF auth.uid() IS NOT NULL THEN
    NEW.working_days_count := OLD.working_days_count;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_set_leave_working_days ON public.leave_requests;
CREATE TRIGGER trg_set_leave_working_days
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_leave_working_days();

-- --------------------------------------------------------------------------
-- 3. Expenses: an approved claim can be marked paid, and nothing else about it can change
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_expense_claim_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
  v_pay_cols TEXT[] := ARRAY['reimbursement_status', 'utr_reference', 'paid_at', 'updated_at'];
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;
  -- Payroll moving a claim in or out of a run (functions below).
  IF COALESCE(current_setting('atlas.payroll_sync', true), '') = 'on' THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> acting_uid THEN
      RAISE EXCEPTION 'You can only submit expense claims for yourself.';
    END IF;
    NEW.status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.reimbursement_status := 'unpaid';
    NEW.utr_reference := NULL;
    NEW.paid_at := NULL;
    NEW.payroll_run_id := NULL;
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Expense claim owner cannot be changed.';
  END IF;

  IF OLD.status = 'approved' AND (to_jsonb(NEW) - v_pay_cols) = (to_jsonb(OLD) - v_pay_cols) THEN
    IF NOT (public.is_hr() OR public.has_permission('expenses.reimburse')) THEN
      RAISE EXCEPTION 'Only HR or finance can mark an expense as paid.';
    END IF;
    IF acting_uid = OLD.user_id THEN RAISE EXCEPTION 'You cannot mark your own expense as paid.'; END IF;
    IF OLD.reimbursement_status = 'paid' THEN RAISE EXCEPTION 'This expense has already been paid.'; END IF;
    IF OLD.reimbursement_status = 'queued_in_payroll' THEN RAISE EXCEPTION 'This expense is already being paid through payroll.'; END IF;
    IF NEW.reimbursement_status <> 'paid' THEN RAISE EXCEPTION 'An approved expense can only be marked as paid.'; END IF;
    NEW.paid_at := NOW();
    PERFORM public._write_audit_log('EXPENSE_REIMBURSED', 'expense_claim', OLD.id::text,
      jsonb_build_object('claimant_id', OLD.user_id, 'amount', OLD.amount, 'utr', NEW.utr_reference));
    RETURN NEW;
  END IF;

  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Decided expense claims (%) cannot be modified or re-decided.', OLD.status;
  END IF;
  NEW.reimbursement_status := OLD.reimbursement_status;
  NEW.utr_reference := OLD.utr_reference;
  NEW.paid_at := OLD.paid_at;
  NEW.payroll_run_id := OLD.payroll_run_id;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION 'Invalid expense claim status transition.';
    END IF;
    IF NOT (public.is_manager_or_above() OR public.is_hr() OR public._is_workflow_decision('expense_claim', OLD.id)) THEN
      RAISE EXCEPTION 'Only managers, HR, or administrators can decide expense claims.';
    END IF;
    IF acting_uid = OLD.user_id THEN
      RAISE EXCEPTION 'You cannot approve or reject your own expense claim.';
    END IF;

    -- A manager's yes is only the first step when finance also has to agree.
    IF NEW.status = 'approved' AND NOT public.is_hr() AND NOT public._is_workflow_decision('expense_claim', OLD.id)
       AND EXISTS (
         SELECT 1 FROM public.workflow_instances wi JOIN public.workflow_step_actions sa ON sa.instance_id = wi.id
         WHERE wi.id = OLD.workflow_instance_id AND wi.status IN ('pending', 'escalated')
           AND sa.step_order > wi.current_step_order AND sa.decision = 'pending'
       ) THEN
      PERFORM public.decide_workflow_step(OLD.workflow_instance_id, 'approved', NEW.review_comment);
      RETURN OLD;
    END IF;

    -- Once the manager has said yes, only the person holding the last step may finish it.
    IF NEW.status = 'approved' AND NOT public.is_hr() AND NOT public._is_workflow_decision('expense_claim', OLD.id)
       AND EXISTS (
         SELECT 1 FROM public.workflow_instances wi JOIN public.workflow_step_actions sa ON sa.instance_id = wi.id
         WHERE wi.id = OLD.workflow_instance_id AND wi.status IN ('pending', 'escalated')
           AND sa.step_order = wi.current_step_order AND sa.assigned_approver_id IS DISTINCT FROM acting_uid
           AND EXISTS (SELECT 1 FROM public.workflow_step_actions e WHERE e.instance_id = wi.id AND e.step_order < sa.step_order AND e.decision = 'approved')
       ) AND NOT public.has_permission('expenses.reimburse') THEN
      RAISE EXCEPTION 'This claim already has a manager''s approval. Finance has to approve it now.';
    END IF;

    NEW.reviewed_by := acting_uid;
    NEW.reviewed_at := NOW();
    PERFORM public._write_audit_log(
      CASE WHEN NEW.status = 'approved' THEN 'EXPENSE_APPROVED' ELSE 'EXPENSE_REJECTED' END,
      'expense_claim', OLD.id::text,
      jsonb_build_object('claimant_id', OLD.user_id, 'amount', OLD.amount, 'comment', NEW.review_comment)
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS expenses_reimburse ON public.expense_claims;
CREATE POLICY expenses_reimburse ON public.expense_claims FOR UPDATE TO authenticated
  USING (public.has_permission('expenses.reimburse')) WITH CHECK (public.has_permission('expenses.reimburse'));

-- Before this fix every payroll run paid every approved claim again. Tie old claims to the run that
-- first included them, so they are not paid once more.
UPDATE public.expense_claims ec SET
  payroll_run_id = r.run_id,
  reimbursement_status = CASE WHEN r.status = 'disbursed' THEN 'paid' ELSE 'queued_in_payroll' END,
  paid_at = CASE WHEN r.status = 'disbursed' THEN COALESCE(r.approved_at, r.pay_date::timestamptz) END
FROM (
  SELECT DISTINCT ON (c.id) c.id AS claim_id, pr.id AS run_id, pr.status, pr.approved_at, pr.pay_date
  FROM public.expense_claims c
  JOIN public.payroll_run_items i ON i.user_id = c.user_id AND i.organisation_id = c.organisation_id AND i.reimbursements > 0
    AND i.created_at >= COALESCE(c.reviewed_at, c.submitted_at::timestamptz)
  JOIN public.payroll_runs pr ON pr.id = i.payroll_run_id
  WHERE c.status = 'approved' AND c.reimbursement_status = 'unpaid'
  ORDER BY c.id, (pr.status = 'disbursed') DESC, pr.pay_date
) r WHERE r.claim_id = ec.id;

-- --------------------------------------------------------------------------
-- 4. Payroll runs: one per legal entity and month; locked for good once paid
-- --------------------------------------------------------------------------
DROP INDEX IF EXISTS public.uq_payroll_runs_org_period;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_runs_org_entity_period
  ON public.payroll_runs (organisation_id, COALESCE(legal_entity_id, '00000000-0000-0000-0000-000000000000'::uuid), period);

CREATE OR REPLACE FUNCTION public.prevent_locked_payroll_item_mutation()
RETURNS TRIGGER AS $$
DECLARE
  v_run UUID;
BEGIN
  FOREACH v_run IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.payroll_run_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.payroll_run_id END
  ] LOOP
    IF v_run IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.payroll_runs WHERE id = v_run AND (status = 'disbursed' OR locked_at IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'Cannot add, change or delete items of a locked or disbursed payroll run.';
    END IF;
  END LOOP;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Runs paid before this fix left their payslips showing "scheduled".
DROP TRIGGER IF EXISTS trg_payslips_lock ON public.payslips;
UPDATE public.payslips ps SET status = 'paid'
FROM public.payroll_runs pr
WHERE pr.id = ps.payroll_run_id AND pr.status = 'disbursed' AND ps.status = 'scheduled';
CREATE TRIGGER trg_payslips_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.payslips
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_item_mutation();

DROP TRIGGER IF EXISTS trg_payroll_run_items_lock ON public.payroll_run_items;
CREATE TRIGGER trg_payroll_run_items_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_run_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_item_mutation();

CREATE OR REPLACE FUNCTION public.settle_payroll_run()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL AND NEW.status = 'disbursed' THEN RAISE EXCEPTION 'Calculate a payroll run before paying it.'; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'disbursed' OR OLD.locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'A paid payroll run cannot be deleted.';
    END IF;
    PERFORM set_config('atlas.payroll_sync', 'on', true);
    UPDATE public.expense_claims SET reimbursement_status = 'unpaid', payroll_run_id = NULL
    WHERE payroll_run_id = OLD.id AND reimbursement_status = 'queued_in_payroll';
    PERFORM set_config('atlas.payroll_sync', '', true);
    DELETE FROM public.payslips WHERE payroll_run_id = OLD.id;
    RETURN OLD;
  END IF;

  -- The run itself is still open here, so its payslips can be settled before it locks.
  IF NEW.status = 'disbursed' AND OLD.status <> 'disbursed' THEN
    IF auth.uid() IS NOT NULL AND OLD.status <> 'ready_for_approval' THEN RAISE EXCEPTION 'Calculate this payroll run before paying it.'; END IF;
    UPDATE public.payslips SET status = 'paid' WHERE payroll_run_id = OLD.id AND status <> 'paid';
    PERFORM set_config('atlas.payroll_sync', 'on', true);
    UPDATE public.expense_claims SET reimbursement_status = 'paid', paid_at = NOW()
    WHERE payroll_run_id = OLD.id AND reimbursement_status = 'queued_in_payroll';
    PERFORM set_config('atlas.payroll_sync', '', true);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_settle_payroll_run ON public.payroll_runs;
CREATE TRIGGER trg_settle_payroll_run
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.settle_payroll_run();

-- --------------------------------------------------------------------------
-- 5. Income tax: just above the 87A limit, tax cannot be more than the income over it (new regime)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_annual_tds_from_slabs(p_annual_income NUMERIC, p_cfg JSONB)
RETURNS NUMERIC AS $$
DECLARE
  v_cess_pct NUMERIC := COALESCE((p_cfg->>'cess_pct')::numeric, 4);
  v_rebate_limit NUMERIC := COALESCE((p_cfg->>'rebate_87a_limit')::numeric, 0);
  v_taxable NUMERIC := GREATEST(0, p_annual_income - COALESCE((p_cfg->>'standard_deduction')::numeric, 0));
  v_tax NUMERIC := 0;
  v_slab JSONB;
  v_lo NUMERIC;
  v_hi NUMERIC;
BEGIN
  IF v_rebate_limit > 0 AND v_taxable <= v_rebate_limit THEN RETURN 0; END IF;

  FOR v_slab IN SELECT * FROM jsonb_array_elements(COALESCE(p_cfg->'slabs', '[]'::jsonb)) LOOP
    v_lo := (v_slab->>'from')::numeric;
    v_hi := NULLIF(v_slab->>'to', '')::numeric;
    IF v_taxable > v_lo THEN
      v_tax := v_tax + (LEAST(v_taxable, COALESCE(v_hi, v_taxable)) - v_lo) * ((v_slab->>'rate_pct')::numeric / 100.0);
    END IF;
  END LOOP;

  IF v_rebate_limit > 0 AND COALESCE((p_cfg->>'marginal_relief')::boolean, FALSE) THEN
    v_tax := LEAST(v_tax, v_taxable - v_rebate_limit);
  END IF;
  RETURN ROUND(v_tax * (1 + v_cess_pct / 100.0), 2);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

UPDATE public.statutory_rule_versions SET config = config || '{"marginal_relief":true}'::jsonb
WHERE rule_type = 'tds_new' AND NOT (config ? 'marginal_relief');

-- --------------------------------------------------------------------------
-- 6. Every company starts with its own rules and defaults
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_people_defaults(p_org_id UUID)
RETURNS VOID AS $$
DECLARE
  v_wf_id UUID;
BEGIN
  INSERT INTO public.statutory_rule_versions (organisation_id, country, state, rule_type, version_label, effective_from, effective_to, config)
  SELECT p_org_id, 'IN', r.state, r.rule_type, r.label, r.from_date::date, r.to_date::date, r.config::jsonb
  FROM (VALUES
    ('ALL', 'pf', 'EPF-IN-2025', '2025-04-01', '2026-09-16', '{"employee_pct":12,"employer_pct":12,"wage_ceiling":15000}'),
    ('ALL', 'pf', 'EPF-IN-2026-09', '2026-09-17', NULL, '{"employee_pct":12,"employer_pct":12,"wage_ceiling":25000}'),
    ('ALL', 'esi', 'ESI-IN-2025', '2025-04-01', NULL, '{"employee_pct":0.75,"employer_pct":3.25,"wage_ceiling":21000}'),
    ('KA', 'pt', 'PT-KA-2025', '2025-04-01', NULL, '{"slabs":[{"min_gross":0,"max_gross":24999,"monthly_tax":0},{"min_gross":25000,"max_gross":null,"monthly_tax":200}]}'),
    ('MH', 'pt', 'PT-MH-2025', '2025-04-01', NULL, '{"slabs":[{"min_gross":0,"max_gross":7500,"monthly_tax":0},{"min_gross":7501,"max_gross":10000,"monthly_tax":175},{"min_gross":10001,"max_gross":null,"monthly_tax":200}]}'),
    ('ALL', 'tds_new', 'TDS-NEW-FY26', '2025-04-01', NULL, '{"standard_deduction":75000,"cess_pct":4,"rebate_87a_limit":1200000,"marginal_relief":true,"slabs":[{"from":0,"to":400000,"rate_pct":0},{"from":400000,"to":800000,"rate_pct":5},{"from":800000,"to":1200000,"rate_pct":10},{"from":1200000,"to":1600000,"rate_pct":15},{"from":1600000,"to":2000000,"rate_pct":20},{"from":2000000,"to":2400000,"rate_pct":25},{"from":2400000,"to":null,"rate_pct":30}]}'),
    ('ALL', 'tds_old', 'TDS-OLD-FY26', '2025-04-01', NULL, '{"standard_deduction":50000,"cess_pct":4,"rebate_87a_limit":500000,"slabs":[{"from":0,"to":250000,"rate_pct":0},{"from":250000,"to":500000,"rate_pct":5},{"from":500000,"to":1000000,"rate_pct":20},{"from":1000000,"to":null,"rate_pct":30}]}')
  ) AS r(state, rule_type, label, from_date, to_date, config)
  WHERE NOT EXISTS (SELECT 1 FROM public.statutory_rule_versions s WHERE s.organisation_id = p_org_id AND s.rule_type = r.rule_type);

  INSERT INTO public.expense_categories (organisation_id, code, name, monthly_cap, annual_cap, requires_receipt) VALUES
    (p_org_id, 'travel', 'Travel & Flight/Rail', 50000, NULL, TRUE),
    (p_org_id, 'food', 'Food & Accommodation', 15000, NULL, TRUE),
    (p_org_id, 'conveyance', 'Local Conveyance', 5000, NULL, FALSE),
    (p_org_id, 'learning', 'Learning & Certifications', NULL, 50000, TRUE),
    (p_org_id, 'equipment', 'Work Equipment / Broadband', 3000, NULL, TRUE)
  ON CONFLICT (organisation_id, code) DO NOTHING;

  INSERT INTO public.leave_types (organisation_id, code, name, is_paid, is_statutory, allow_half_day, requires_attachment, color) VALUES
    (p_org_id, 'annual', 'Earned / Annual Leave (EL)', TRUE, TRUE, TRUE, FALSE, '#E8732A'),
    (p_org_id, 'casual', 'Casual Leave (CL)', TRUE, FALSE, TRUE, FALSE, '#2B7A78'),
    (p_org_id, 'sick', 'Sick Leave (SL)', TRUE, TRUE, TRUE, TRUE, '#C0392B'),
    (p_org_id, 'unpaid', 'Loss of Pay (LOP)', FALSE, FALSE, TRUE, FALSE, '#718096'),
    (p_org_id, 'comp_off', 'Compensatory Off', TRUE, FALSE, TRUE, FALSE, '#5A67D8'),
    (p_org_id, 'maternity', 'Maternity Leave', TRUE, TRUE, FALSE, TRUE, '#B83280'),
    (p_org_id, 'paternity', 'Paternity Leave', TRUE, FALSE, FALSE, FALSE, '#2B6CB0'),
    (p_org_id, 'bereavement', 'Bereavement Leave', TRUE, FALSE, FALSE, FALSE, '#4A5568')
  ON CONFLICT (organisation_id, code) DO NOTHING;

  INSERT INTO public.document_categories (organisation_id, code, name, scope, requires_expiry, requires_acknowledgement) VALUES
    (p_org_id, 'identity', 'Identity Proof (PAN/Passport/Aadhaar)', 'employee', TRUE, FALSE),
    (p_org_id, 'contract', 'Offer & Appointment Letters', 'employee', FALSE, TRUE),
    (p_org_id, 'education', 'Educational Certificates', 'employee', FALSE, FALSE),
    (p_org_id, 'tax', 'Tax Documents / Form 16', 'employee', FALSE, FALSE),
    (p_org_id, 'handbook', 'Employee Handbook & Policies', 'company', FALSE, TRUE),
    (p_org_id, 'circular', 'HR Circulars & Notices', 'company', FALSE, FALSE)
  ON CONFLICT (organisation_id, code) DO NOTHING;

  INSERT INTO public.shifts (organisation_id, code, name, shift_type, start_time, end_time, working_hours, grace_minutes)
  VALUES (p_org_id, 'GEN', 'General Shift (9:30–6:30)', 'fixed', '09:30', '18:30', 9.0, 15)
  ON CONFLICT (organisation_id, code) DO NOTHING;

  INSERT INTO public.attendance_policies (organisation_id, name, is_default)
  SELECT p_org_id, 'Default Attendance Policy', TRUE
  WHERE NOT EXISTS (SELECT 1 FROM public.attendance_policies WHERE organisation_id = p_org_id AND is_default);

  INSERT INTO public.overtime_rules (organisation_id, name, min_daily_ot_minutes, weekday_multiplier, weekend_multiplier, holiday_multiplier)
  SELECT p_org_id, 'Standard Overtime Rule', 30, 1.50, 2.00, 2.00
  WHERE NOT EXISTS (SELECT 1 FROM public.overtime_rules WHERE organisation_id = p_org_id);

  IF NOT EXISTS (SELECT 1 FROM public.workflow_definitions WHERE organisation_id = p_org_id AND entity_type = 'overtime_request') THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, is_default)
    VALUES (p_org_id, 'overtime_request', 'Default Overtime Approval', 'Reporting manager approval for overtime', TRUE)
    RETURNING id INTO v_wf_id;
    INSERT INTO public.workflow_steps_config (organisation_id, workflow_id, step_order, label, approver_type, sla_hours, escalate_to_role_code)
    VALUES (p_org_id, v_wf_id, 1, 'Manager Review', 'reporting_manager', 48, 'hr_admin');
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.seed_people_defaults(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.seed_new_organisation()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public.seed_org_defaults(NEW.id);
  PERFORM public.seed_people_defaults(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_seed_new_organisation ON public.organisations;
CREATE TRIGGER trg_seed_new_organisation
  AFTER INSERT ON public.organisations
  FOR EACH ROW EXECUTE FUNCTION public.seed_new_organisation();

-- EPF wage limit: Rs 15,000 -> Rs 25,000 from 17 September 2026 (S.O. 5109(E)).
-- Only rules still on the old Rs 15,000 limit move; a limit a company set for itself stays.
WITH moved AS (
  UPDATE public.statutory_rule_versions SET effective_to = '2026-09-16'
  WHERE rule_type = 'pf' AND active AND effective_from < '2026-09-17' AND effective_to IS NULL
    AND (config->>'wage_ceiling')::numeric = 15000
  RETURNING organisation_id, country, state, config
)
INSERT INTO public.statutory_rule_versions (organisation_id, country, state, rule_type, version_label, effective_from, config)
SELECT DISTINCT ON (m.organisation_id, m.state) m.organisation_id, m.country, m.state, 'pf', 'EPF-IN-2026-09', '2026-09-17'::date, m.config || '{"wage_ceiling":25000}'::jsonb
FROM moved m
WHERE NOT EXISTS (
  SELECT 1 FROM public.statutory_rule_versions s
  WHERE s.organisation_id = m.organisation_id AND s.rule_type = 'pf' AND s.active AND s.effective_from >= '2026-09-17'
);

SELECT public.seed_org_defaults(id), public.seed_people_defaults(id) FROM public.organisations;

-- Overtime pay rate comes from the company's rule, never from the request.
CREATE OR REPLACE FUNCTION public.set_overtime_multiplier()
RETURNS TRIGGER AS $$
DECLARE
  v_rule RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO v_rule FROM public.overtime_rules WHERE organisation_id = NEW.organisation_id LIMIT 1;
  NEW.multiplier := CASE
    WHEN v_rule IS NULL THEN 1.5
    WHEN public.calculate_leave_working_days(NEW.user_id, NEW.work_date, NEW.work_date, FALSE, FALSE, TRUE, FALSE) = 0 THEN v_rule.weekend_multiplier
    WHEN public.calculate_leave_working_days(NEW.user_id, NEW.work_date, NEW.work_date, FALSE, TRUE, FALSE, FALSE) = 0 THEN v_rule.holiday_multiplier
    ELSE v_rule.weekday_multiplier END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_overtime_multiplier ON public.overtime_requests;
CREATE TRIGGER trg_overtime_multiplier
  BEFORE INSERT ON public.overtime_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_overtime_multiplier();

-- --------------------------------------------------------------------------
-- 7. The payroll calculation
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_payroll_run(
  p_period TEXT,
  p_period_start DATE,
  p_period_end DATE,
  p_pay_date DATE,
  p_legal_entity_id UUID DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_period TEXT;
  v_run_id UUID;
  v_locked BOOLEAN;
  v_esi_cfg JSONB;
  v_pt_cfg JSONB;
  v_tds_new_cfg JSONB;
  v_tds_old_cfg JSONB;
  v_days INT;
  v_work_days NUMERIC;
  v_from DATE;
  v_to DATE;
  v_paid_days INT;
  v_emp RECORD;
  v_sal RECORD;
  v_seg RECORD;
  v_regime TEXT;
  v_state TEXT;
  v_bank_last4 CHAR(4);
  v_lop NUMERIC;
  v_ot_units NUMERIC;
  v_reimb NUMERIC;
  v_full NUMERIC;
  v_basic NUMERIC;
  v_hra NUMERIC;
  v_allow NUMERIC;
  v_ot_pay NUMERIC;
  v_lop_ded NUMERIC;
  v_gross NUMERIC;
  v_earned_basic NUMERIC;
  v_share NUMERIC;
  v_wage NUMERIC;
  v_epf_emp NUMERIC;
  v_epf_empr NUMERIC;
  v_esi_emp NUMERIC;
  v_esi_empr NUMERIC;
  v_pt NUMERIC;
  v_tds NUMERIC;
  v_net NUMERIC;
  v_slab JSONB;
  v_emp_count INT := 0;
  v_elsewhere INT := 0;
  v_tot_gross NUMERIC := 0;
  v_tot_tax NUMERIC := 0;
  v_tot_net NUMERIC := 0;
BEGIN
  IF v_uid IS NOT NULL AND NOT (public.is_hr() OR public.has_permission('payroll.process')) THEN
    RAISE EXCEPTION 'Insufficient privileges to calculate payroll runs.';
  END IF;
  IF p_period_end < p_period_start THEN RAISE EXCEPTION 'Invalid payroll period dates.'; END IF;
  v_days := p_period_end - p_period_start + 1;

  -- "Oct 2026" and "October 2026" are the same month.
  v_period := CASE
    WHEN p_period_start = date_trunc('month', p_period_start)::date
     AND p_period_end = (date_trunc('month', p_period_start) + INTERVAL '1 month - 1 day')::date
    THEN to_char(p_period_start, 'FMMonth YYYY') ELSE trim(p_period) END;

  SELECT id, (status = 'disbursed' OR locked_at IS NOT NULL) INTO v_run_id, v_locked
  FROM public.payroll_runs
  WHERE organisation_id = v_org AND legal_entity_id IS NOT DISTINCT FROM p_legal_entity_id
    AND (period = v_period OR (period_start = p_period_start AND period_end = p_period_end))
  ORDER BY (status = 'disbursed') DESC, created_at LIMIT 1 FOR UPDATE;

  IF v_locked THEN
    RAISE EXCEPTION 'Payroll run for % is locked/disbursed and cannot be recalculated.', v_period;
  END IF;
  IF v_run_id IS NULL THEN
    INSERT INTO public.payroll_runs (organisation_id, legal_entity_id, period, period_start, period_end, pay_date, status)
    VALUES (v_org, p_legal_entity_id, v_period, p_period_start, p_period_end, p_pay_date, 'draft')
    RETURNING id INTO v_run_id;
  ELSE
    UPDATE public.payroll_runs SET period = v_period, period_start = p_period_start, period_end = p_period_end, pay_date = p_pay_date
    WHERE id = v_run_id;
  END IF;

  DELETE FROM public.payroll_run_items WHERE payroll_run_id = v_run_id;
  DELETE FROM public.payslips WHERE payroll_run_id = v_run_id;
  PERFORM set_config('atlas.payroll_sync', 'on', true);
  UPDATE public.expense_claims SET reimbursement_status = 'unpaid', payroll_run_id = NULL
  WHERE payroll_run_id = v_run_id AND reimbursement_status = 'queued_in_payroll';

  SELECT config INTO v_esi_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'esi' AND active AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;
  SELECT config INTO v_tds_new_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'tds_new' AND active AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;
  SELECT config INTO v_tds_old_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'tds_old' AND active AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;

  FOR v_emp IN
    SELECT e.id AS emp_id, e.profile_id, b.state AS branch_state,
      COALESCE(e.joining_date, p.joined_date) AS joined,
      CASE WHEN public._is_leaving(e.lifecycle_status) OR p.account_status = 'deactivated' THEN e.last_working_date END AS last_day,
      e.lifecycle_status
    FROM public.employees e
    JOIN public.profiles p ON p.id = e.profile_id
    LEFT JOIN public.branches b ON b.id = e.branch_id
    WHERE e.organisation_id = v_org
      AND (p_legal_entity_id IS NULL OR e.legal_entity_id = p_legal_entity_id)
      AND NOT (e.lifecycle_status IN ('exited', 'retired', 'terminated') AND e.last_working_date IS NULL)
      -- Their last salary was already settled at exit.
      AND NOT EXISTS (SELECT 1 FROM public.fnf_settlements f WHERE f.employee_id = e.id AND f.status IN ('approved', 'paid') AND f.pending_salary > 0 AND f.last_working_date BETWEEN p_period_start AND p_period_end)
  LOOP
    v_from := GREATEST(p_period_start, COALESCE(v_emp.joined, p_period_start));
    v_to := LEAST(p_period_end, COALESCE(v_emp.last_day, p_period_end));
    IF v_from > v_to THEN CONTINUE; END IF;
    v_paid_days := v_to - v_from + 1;

    SELECT * INTO v_sal FROM public.employee_salary_assignments esa
    WHERE esa.employee_id = v_emp.emp_id AND esa.effective_from <= p_period_end
      AND (esa.effective_to IS NULL OR esa.effective_to >= p_period_start)
    ORDER BY esa.effective_from DESC, esa.created_at DESC LIMIT 1;
    IF NOT FOUND THEN CONTINUE; END IF;

    IF EXISTS (SELECT 1 FROM public.payslips ps WHERE ps.user_id = v_emp.profile_id AND ps.period = v_period) THEN
      v_elsewhere := v_elsewhere + 1;
      CONTINUE;
    END IF;

    v_full := v_sal.monthly_basic + v_sal.monthly_hra + v_sal.monthly_allowances;
    v_basic := ROUND(v_sal.monthly_basic * v_paid_days / v_days, 2);
    v_hra := ROUND(v_sal.monthly_hra * v_paid_days / v_days, 2);
    v_allow := ROUND(v_sal.monthly_allowances * v_paid_days / v_days, 2);

    -- Unpaid leave: only the working days that fall inside this month, out of this month's working days.
    v_work_days := public.calculate_leave_working_days(v_emp.profile_id, p_period_start, p_period_end);
    SELECT COALESCE(SUM(public.calculate_leave_working_days(lr.user_id, GREATEST(lr.start_date, v_from), LEAST(lr.end_date, v_to), COALESCE(lr.is_half_day, FALSE))), 0) INTO v_lop
    FROM public.leave_requests lr
    WHERE lr.user_id = v_emp.profile_id AND lr.organisation_id = v_org AND lr.status = 'approved'
      AND lr.start_date <= v_to AND lr.end_date >= v_from
      AND (lr.leave_type = 'unpaid' OR EXISTS (
        SELECT 1 FROM public.leave_types lt WHERE lt.organisation_id = v_org AND lt.code = lr.leave_type_code AND NOT lt.is_paid));
    v_lop_ded := LEAST(v_basic + v_hra + v_allow, ROUND(v_full * v_lop / GREATEST(v_work_days, 1), 2));

    SELECT COALESCE(SUM(COALESCE(ot.approved_minutes, ot.requested_minutes) / 60.0 * ot.multiplier), 0) INTO v_ot_units
    FROM public.overtime_requests ot
    WHERE ot.user_id = v_emp.profile_id AND ot.organisation_id = v_org AND ot.status = 'approved'
      AND ot.work_date BETWEEN p_period_start AND p_period_end;
    v_ot_pay := ROUND(v_full / v_days / 8.0 * v_ot_units, 2);
    v_gross := GREATEST(0, v_basic + v_hra + v_allow + v_ot_pay - v_lop_ded);

    -- Each approved expense goes into one run only.
    WITH taken AS (
      UPDATE public.expense_claims SET reimbursement_status = 'queued_in_payroll', payroll_run_id = v_run_id
      WHERE user_id = v_emp.profile_id AND organisation_id = v_org AND status = 'approved' AND reimbursement_status = 'unpaid'
      RETURNING amount
    ) SELECT COALESCE(SUM(amount), 0) INTO v_reimb FROM taken;

    SELECT tax_regime INTO v_regime FROM public.employee_statutory_ids WHERE employee_id = v_emp.emp_id;
    v_regime := COALESCE(v_regime, 'new');
    SELECT account_last4 INTO v_bank_last4 FROM public.employee_bank_accounts WHERE employee_id = v_emp.emp_id AND is_primary = TRUE LIMIT 1;

    -- PF on basic actually earned. If the rule changes mid-month, each part of the month uses its own limit.
    v_epf_emp := 0; v_epf_empr := 0;
    v_earned_basic := CASE WHEN v_full > 0 THEN GREATEST(0, v_basic - v_lop_ded * v_sal.monthly_basic / v_full) ELSE 0 END;
    FOR v_seg IN
      SELECT r.config, COUNT(*)::numeric AS days
      FROM generate_series(v_from, v_to, INTERVAL '1 day') d
      CROSS JOIN LATERAL (
        SELECT s.config FROM public.statutory_rule_versions s
        WHERE s.organisation_id = v_org AND s.rule_type = 'pf' AND s.active
          AND s.effective_from <= d::date AND (s.effective_to IS NULL OR s.effective_to >= d::date)
        ORDER BY s.effective_from DESC LIMIT 1
      ) r GROUP BY r.config
    LOOP
      v_share := v_seg.days / v_paid_days;
      v_wage := v_earned_basic * v_share;
      IF COALESCE((v_seg.config->>'wage_ceiling')::numeric, 0) > 0 THEN
        v_wage := LEAST(v_wage, (v_seg.config->>'wage_ceiling')::numeric * v_share);
      END IF;
      v_epf_emp := v_epf_emp + v_wage * COALESCE((v_seg.config->>'employee_pct')::numeric, 12) / 100.0;
      v_epf_empr := v_epf_empr + v_wage * COALESCE((v_seg.config->>'employer_pct')::numeric, 12) / 100.0;
    END LOOP;
    v_epf_emp := ROUND(v_epf_emp, 2); v_epf_empr := ROUND(v_epf_empr, 2);

    -- ESI: whether someone is covered depends on their normal monthly wage, not on a short month.
    v_esi_emp := 0; v_esi_empr := 0;
    IF v_esi_cfg IS NOT NULL AND v_full <= COALESCE((v_esi_cfg->>'wage_ceiling')::numeric, 21000) THEN
      v_esi_emp := ROUND(v_gross * COALESCE((v_esi_cfg->>'employee_pct')::numeric, 0.75) / 100.0, 2);
      v_esi_empr := ROUND(v_gross * COALESCE((v_esi_cfg->>'employer_pct')::numeric, 3.25) / 100.0, 2);
    END IF;

    v_pt := 0;
    v_state := COALESCE(v_emp.branch_state, 'KA');
    SELECT config INTO v_pt_cfg FROM public.statutory_rule_versions
    WHERE organisation_id = v_org AND rule_type = 'pt' AND active
      AND state IN (v_state, 'ALL') AND effective_from <= p_period_end
      AND (effective_to IS NULL OR effective_to >= p_period_end)
    ORDER BY (state = v_state) DESC, effective_from DESC LIMIT 1;
    IF v_pt_cfg IS NOT NULL THEN
      FOR v_slab IN SELECT * FROM jsonb_array_elements(COALESCE(v_pt_cfg->'slabs', '[]'::jsonb)) LOOP
        IF v_gross >= (v_slab->>'min_gross')::numeric AND (NULLIF(v_slab->>'max_gross', '') IS NULL OR v_gross < (v_slab->>'max_gross')::numeric + 1) THEN
          v_pt := COALESCE((v_slab->>'monthly_tax')::numeric, 0);
        END IF;
      END LOOP;
    END IF;

    -- TDS: a year at the normal wage, charged for the part of this month worked.
    v_tds := ROUND(public.compute_annual_tds_from_slabs(
      GREATEST(0, v_full + v_ot_pay - v_lop_ded) * 12,
      CASE WHEN v_regime = 'old' AND v_tds_old_cfg IS NOT NULL THEN v_tds_old_cfg ELSE COALESCE(v_tds_new_cfg, '{}'::jsonb) END
    ) / 12.0 * v_paid_days / v_days, 2);

    v_net := GREATEST(0, ROUND(v_gross + v_reimb - (v_epf_emp + v_esi_emp + v_pt + v_tds + v_sal.monthly_fixed_deductions), 2));

    INSERT INTO public.payroll_run_items (
      organisation_id, payroll_run_id, user_id, employee_id, days_in_period, lop_days,
      basic, hra, allowances, overtime_pay, reimbursements, gross_earnings, lop_deduction,
      epf_employee, epf_employer, esi_employee, esi_employer, pt_deduction, tds_deduction,
      other_deductions, net_pay, components_snapshot
    ) VALUES (
      v_org, v_run_id, v_emp.profile_id, v_emp.emp_id, v_days, v_lop,
      v_basic, v_hra, v_allow, v_ot_pay, v_reimb, v_gross, v_lop_ded,
      v_epf_emp, v_epf_empr, v_esi_emp, v_esi_empr, v_pt, v_tds,
      v_sal.monthly_fixed_deductions, v_net,
      jsonb_build_object('regime', v_regime, 'state', v_state, 'paid_days', v_paid_days, 'working_days', v_work_days,
        'paid_from', v_from, 'paid_to', v_to, 'esi_cfg', v_esi_cfg, 'pt_cfg', v_pt_cfg)
    );

    INSERT INTO public.payslips (
      organisation_id, payroll_run_id, user_id, period, pay_date,
      base_salary, bonus, allowances, tax_deduction, benefits_deduction, net_pay, currency, status, bank_last4
    ) VALUES (
      v_org, v_run_id, v_emp.profile_id, v_period, p_pay_date,
      v_basic + v_hra, v_ot_pay + v_reimb, v_allow, v_tds, v_epf_emp + v_esi_emp + v_pt + v_sal.monthly_fixed_deductions + v_lop_ded,
      v_net, 'INR', 'scheduled', v_bank_last4
    );

    v_emp_count := v_emp_count + 1;
    v_tot_gross := v_tot_gross + v_gross + v_reimb;
    v_tot_tax := v_tot_tax + v_tds;
    v_tot_net := v_tot_net + v_net;
  END LOOP;
  PERFORM set_config('atlas.payroll_sync', '', true);

  IF v_emp_count = 0 AND v_elsewhere > 0 THEN
    RAISE EXCEPTION 'Everyone here is already in another payroll run for %.', v_period;
  END IF;

  UPDATE public.payroll_runs
  SET employees_count = v_emp_count, gross_total = v_tot_gross, tax_total = v_tot_tax, net_total = v_tot_net, status = 'ready_for_approval'
  WHERE id = v_run_id;

  PERFORM public._write_audit_log('PAYROLL_CALCULATED', 'payroll_run', v_run_id::text, jsonb_build_object('period', v_period, 'employees', v_emp_count, 'net_total', v_tot_net));
  RETURN v_run_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 8. Payroll Intelligence: opens (it saves its default settings the first time, so it
--    cannot be read-only), and a manager without a department no longer sees everyone.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_payroll_expense_intel_v2(
  p_months INT DEFAULT 6,
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_full BOOLEAN := (public.is_hr() OR public.is_ceo_or_admin());
  v_is_mgr BOOLEAN := public.is_manager_or_above();
  v_my_dept UUID;
  v_eff_dept UUID;
  v_cfg public.intel_rules_config;
  v_runs JSONB := '[]'::jsonb;
  v_components JSONB := '{}'::jsonb;
  v_ageing JSONB := '[]'::jsonb;
  v_avg_gross NUMERIC := 0;
  v_avg_exp NUMERIC := 0;
  v_run_cnt INT := 0;
  v_exp_months INT := 0;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (v_is_full OR v_is_mgr) THEN
    RAISE EXCEPTION 'Restricted: Manager, Finance, HR, CEO, or Admin role required.';
  END IF;

  v_cfg := public._get_intel_rules(v_org);
  SELECT department_id INTO v_my_dept FROM public.profiles WHERE id = auth.uid();
  v_eff_dept := CASE WHEN v_is_full THEN p_dept_id ELSE v_my_dept END;
  IF NOT v_is_full AND v_my_dept IS NULL THEN
    RAISE EXCEPTION 'You are not in a department yet, so there is nothing to show. Ask HR to set your department.';
  END IF;

  -- Org-wide runs only for full roles (managers never receive company-wide salary totals)
  IF v_is_full THEN
    SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.pay_date DESC), '[]'::jsonb) INTO v_runs
    FROM (
      SELECT pr.id, pr.period, pr.pay_date, pr.status, pr.employees_count, pr.gross_total, pr.tax_total, pr.net_total,
             COALESCE((SELECT sum(basic) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS basic_total,
             COALESCE((SELECT sum(hra) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS hra_total,
             COALESCE((SELECT sum(allowances) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS allowances_total,
             COALESCE((SELECT sum(overtime_pay) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS ot_total,
             COALESCE((SELECT sum(lop_deduction) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS lop_total,
             COALESCE((SELECT sum(reimbursements) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS reimb_total,
             COALESCE((SELECT sum(epf_employer + esi_employer) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS employer_contrib_total
      FROM public.payroll_runs pr WHERE pr.organisation_id = v_org
      ORDER BY pr.pay_date DESC LIMIT GREATEST(1, LEAST(24, COALESCE(p_months, 6)))
    ) r;

    SELECT jsonb_build_object(
      'basic', COALESCE(sum(basic), 0),
      'hra', COALESCE(sum(hra), 0),
      'allowances', COALESCE(sum(allowances), 0),
      'bonus', COALESCE(sum(bonus), 0),
      'arrears', COALESCE(sum(arrears), 0),
      'overtime_pay', COALESCE(sum(overtime_pay), 0),
      'reimbursements_in_payroll', COALESCE(sum(reimbursements), 0),
      'lop_deduction', COALESCE(sum(lop_deduction), 0),
      'epf_employee', COALESCE(sum(epf_employee), 0),
      'esi_employee', COALESCE(sum(esi_employee), 0),
      'pt_deduction', COALESCE(sum(pt_deduction), 0),
      'tds_deduction', COALESCE(sum(tds_deduction), 0),
      'other_deductions', COALESCE(sum(other_deductions), 0),
      'epf_employer', COALESCE(sum(epf_employer), 0),
      'esi_employer', COALESCE(sum(esi_employer), 0)
    ) INTO v_components
    FROM public.payroll_run_items WHERE organisation_id = v_org;

    SELECT count(*)::int, COALESCE(avg(gross_total), 0) INTO v_run_cnt, v_avg_gross FROM public.payroll_runs WHERE organisation_id = v_org;
  END IF;

  SELECT count(DISTINCT to_char(submitted_at, 'YYYY-MM'))::int,
         COALESCE(sum(amount), 0) / GREATEST(1, count(DISTINCT to_char(submitted_at, 'YYYY-MM')))
  INTO v_exp_months, v_avg_exp
  FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
  WHERE ec.organisation_id = v_org
    AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
    AND (p_branch_id IS NULL OR p.branch_id = p_branch_id);

  -- Reimbursement ageing buckets (only unpaid approved claims)
  SELECT COALESCE(jsonb_agg(row_to_json(ag)), '[]'::jsonb) INTO v_ageing
  FROM (
    SELECT bucket, count(*)::int AS claims, COALESCE(sum(amount), 0) AS amount FROM (
      SELECT ec.amount,
        CASE
          WHEN CURRENT_DATE - ec.submitted_at <= 7 THEN '0–7 days'
          WHEN CURRENT_DATE - ec.submitted_at <= 15 THEN '8–15 days'
          WHEN CURRENT_DATE - ec.submitted_at <= 30 THEN '16–30 days'
          ELSE '30+ days'
        END AS bucket
      FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
      WHERE ec.organisation_id = v_org AND ec.status = 'approved' AND ec.reimbursement_status <> 'paid'
        AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
        AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
    ) sub GROUP BY bucket
  ) ag;

  RETURN jsonb_build_object(
    'access_scope', CASE WHEN v_is_full THEN 'organisation' ELSE 'department' END,
    'rules', row_to_json(v_cfg),
    'runs', v_runs,
    'components', v_components,
    'reimbursement_ageing', v_ageing,
    'by_department', COALESCE((
      SELECT jsonb_agg(row_to_json(d)) FROM (
        SELECT COALESCE(dep.name, 'Unassigned') AS department,
               ROUND(COALESCE(sum(pri.gross_earnings), 0), 2) AS payroll_gross,
               ROUND(COALESCE(sum(pri.net_pay), 0), 2) AS payroll_net,
               ROUND(COALESCE(sum(pri.epf_employer + pri.esi_employer), 0), 2) AS employer_contrib,
               count(DISTINCT pri.user_id)::int AS employees
        FROM public.payroll_run_items pri
        JOIN public.profiles p ON p.id = pri.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        WHERE pri.organisation_id = v_org
          AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        GROUP BY dep.name ORDER BY payroll_gross DESC
      ) d
    ), '[]'::jsonb),
    'by_branch', COALESCE((
      SELECT jsonb_agg(row_to_json(b)) FROM (
        SELECT COALESCE(br.name, 'Unassigned') AS branch,
               ROUND(COALESCE(sum(pri.gross_earnings), 0), 2) AS payroll_gross
        FROM public.payroll_run_items pri
        JOIN public.profiles p ON p.id = pri.user_id
        LEFT JOIN public.branches br ON br.id = p.branch_id
        WHERE pri.organisation_id = v_org
          AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        GROUP BY br.name ORDER BY payroll_gross DESC
      ) b
    ), '[]'::jsonb),
    'expense_by_department', COALESCE((
      SELECT jsonb_agg(row_to_json(ed)) FROM (
        SELECT COALESCE(dep.name, 'Unassigned') AS department,
               count(*)::int AS claims,
               ROUND(COALESCE(sum(ec.amount), 0), 2) AS total_amount
        FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        WHERE ec.organisation_id = v_org
          AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        GROUP BY dep.name ORDER BY total_amount DESC
      ) ed
    ), '[]'::jsonb),
    'expense_monthly', COALESCE((
      SELECT jsonb_agg(row_to_json(em) ORDER BY em.ym ASC) FROM (
        SELECT to_char(COALESCE(ec.expense_date, ec.submitted_at), 'YYYY-MM') AS ym,
               count(*)::int AS claims, ROUND(COALESCE(sum(ec.amount), 0), 2) AS total
        FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
        WHERE ec.organisation_id = v_org
          AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        GROUP BY ym
      ) em
    ), '[]'::jsonb),
    'expenses', (
      SELECT jsonb_build_object(
        'total_claims', count(*),
        'submitted_amount', COALESCE(sum(ec.amount), 0),
        'approved_amount', COALESCE(sum(ec.amount) FILTER (WHERE ec.status = 'approved'), 0),
        'pending_count', count(*) FILTER (WHERE ec.status = 'pending'),
        'pending_amount', COALESCE(sum(ec.amount) FILTER (WHERE ec.status = 'pending'), 0),
        'approved_unpaid_amount', COALESCE(sum(ec.amount) FILTER (WHERE ec.status = 'approved' AND ec.reimbursement_status <> 'paid'), 0),
        'paid_amount', COALESCE(sum(ec.amount) FILTER (WHERE ec.reimbursement_status = 'paid' AND (ec.paid_at IS NOT NULL OR COALESCE(ec.utr_reference, '') <> '')), 0),
        'rejected_count', count(*) FILTER (WHERE ec.status = 'rejected'),
        'overdue_reimbursements', count(*) FILTER (WHERE ec.status = 'approved' AND ec.reimbursement_status <> 'paid' AND ec.submitted_at < CURRENT_DATE - v_cfg.reimbursement_overdue_days),
        'by_category', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('category', c.category, 'total', c.tot, 'count', c.cnt))
          FROM (SELECT ec2.category, sum(ec2.amount) AS tot, count(*)::int AS cnt FROM public.expense_claims ec2 JOIN public.profiles p2 ON p2.id = ec2.user_id
                WHERE ec2.organisation_id = v_org AND (v_eff_dept IS NULL OR p2.department_id = v_eff_dept) AND (p_branch_id IS NULL OR p2.branch_id = p_branch_id)
                GROUP BY ec2.category ORDER BY tot DESC) c
        ), '[]'::jsonb)
      )
      FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
      WHERE ec.organisation_id = v_org AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept) AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
    ),
    'budgets', COALESCE((
      SELECT jsonb_agg(row_to_json(bg) ORDER BY bg.period DESC) FROM (
        SELECT b.id, b.period, b.payroll_budget, b.expense_budget, dep.name AS department, br.name AS branch
        FROM public.intel_budgets b
        LEFT JOIN public.departments dep ON dep.id = b.department_id
        LEFT JOIN public.branches br ON br.id = b.branch_id
        WHERE b.organisation_id = v_org AND (v_eff_dept IS NULL OR b.department_id = v_eff_dept OR b.department_id IS NULL)
        LIMIT 24
      ) bg
    ), '[]'::jsonb),
    'anomalies', COALESCE((
      SELECT jsonb_agg(row_to_json(a) ORDER BY a.detected_at DESC) FROM (
        SELECT ia.*,
               CASE WHEN v_is_full THEN p.name ELSE NULL END AS employee_name,
               dep.name AS department_name,
               rev.name AS assigned_reviewer_name
        FROM public.intel_anomalies ia
        LEFT JOIN public.profiles p ON p.id = ia.employee_id
        LEFT JOIN public.departments dep ON dep.id = ia.department_id
        LEFT JOIN public.profiles rev ON rev.id = ia.assigned_reviewer_id
        WHERE ia.organisation_id = v_org
          AND (v_eff_dept IS NULL OR ia.department_id = v_eff_dept)
          AND (v_is_full OR ia.domain = 'expense') -- managers never see employee-level salary anomalies!
        LIMIT 150
      ) a
    ), '[]'::jsonb),
    'forecast_snapshots', COALESCE((
      SELECT jsonb_agg(row_to_json(fs) ORDER BY fs.target_period DESC) FROM public.intel_forecast_snapshots fs WHERE fs.organisation_id = v_org AND v_is_full
    ), '[]'::jsonb),
    'policy_rules', COALESCE((
      SELECT jsonb_agg(row_to_json(pc) ORDER BY pc.name ASC) FROM (
        SELECT code, name, monthly_cap, annual_cap, requires_receipt, active
        FROM public.expense_categories WHERE organisation_id = v_org
      ) pc
    ), '[]'::jsonb),
    'reimbursement_details', COALESCE((
      SELECT jsonb_agg(row_to_json(rd)) FROM (
        SELECT ec.id, ec.title, ec.category, ec.amount, ec.status, ec.reimbursement_status,
               ec.submitted_at, ec.expense_date, ec.paid_at, ec.utr_reference, ec.receipt_ref, ec.receipt_file_id,
               CASE WHEN v_is_full THEN p.name ELSE NULL END AS employee_name,
               COALESCE(dep.name, 'Unassigned') AS department_name,
               GREATEST(0, (CURRENT_DATE - ec.submitted_at))::int AS age_days
        FROM public.expense_claims ec
        JOIN public.profiles p ON p.id = ec.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        WHERE ec.organisation_id = v_org
          AND (v_eff_dept IS NULL OR p.department_id = v_eff_dept)
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        ORDER BY ec.submitted_at DESC LIMIT 60
      ) rd
    ), '[]'::jsonb),
    'anomaly_trend', COALESCE((
      SELECT jsonb_agg(row_to_json(at) ORDER BY at.ym ASC) FROM (
        SELECT to_char(ia.detected_at, 'YYYY-MM') AS ym,
               count(*) FILTER (WHERE ia.severity = 'critical')::int AS critical,
               count(*) FILTER (WHERE ia.severity = 'high')::int AS high,
               count(*) FILTER (WHERE ia.severity = 'medium')::int AS medium,
               count(*) FILTER (WHERE ia.severity = 'low')::int AS low
        FROM public.intel_anomalies ia
        WHERE ia.organisation_id = v_org
          AND (v_eff_dept IS NULL OR ia.department_id = v_eff_dept)
          AND (v_is_full OR ia.domain = 'expense')
        GROUP BY ym
      ) at
    ), '[]'::jsonb),
    'reviewers', COALESCE((
      SELECT jsonb_agg(row_to_json(rv) ORDER BY rv.name ASC) FROM (
        SELECT id, name, role::text AS role, department_id FROM public.profiles
        WHERE organisation_id = v_org AND account_status = 'active'
          AND role::text IN ('hr', 'admin', 'super_admin', 'ceo', 'manager')
      ) rv
    ), '[]'::jsonb),
    'forecast', jsonb_build_object(
      'is_estimate', TRUE,
      'payroll_periods_available', v_run_cnt,
      'expense_months_available', v_exp_months,
      'next_month_payroll_est', ROUND(v_avg_gross, 2),
      'next_month_expense_est', ROUND(v_avg_exp, 2),
      'next_quarter_total_est', ROUND((v_avg_gross + v_avg_exp) * 3, 2),
      'confidence', CASE
        WHEN v_is_full AND v_run_cnt < 2 THEN 'Insufficient / Low (<2 payroll runs)'
        WHEN v_is_full AND v_run_cnt < 4 THEN 'Low (2–3 payroll runs)'
        ELSE 'Moderate (rolling historical average)'
      END,
      'methodology', 'Deterministic rolling mean of stored Atlas Core payroll runs and submitted expense claims (not a committed accounting budget; reimbursements already inside payroll are separated to avoid double-counting).'
    ),
    'atlas_flow_enabled', public.is_addon_enabled('atlas_flow', v_org)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

NOTIFY pgrst, 'reload schema';

COMMIT;
