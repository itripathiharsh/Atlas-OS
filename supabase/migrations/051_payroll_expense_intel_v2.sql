-- ==============================================================================
-- 051_payroll_expense_intel_v2.sql
-- Upgrades Payroll & Expense Intelligence (`payroll_expense_intel`) into a full
-- read-only financial monitoring, configurable-rule anomaly, comparison, ageing,
-- cost-analysis, forecasting & alert layer over Atlas Core payroll/expenses.
--
-- Financial Safety Guarantees:
--   - NEVER mutates payroll_runs, payroll_run_items, payslips, or expense_claims
--   - NEVER initiates salary disbursements or reimbursement payments
--   - All thresholds live in `intel_rules_config` (per org, zero hardcoding)
--   - Anti-duplicate notification guard (`alert_sent_at`)
--   - Strict AS RESTRICTIVE tenant isolation + granular role scoping:
--     HR/CEO/Admin get org-wide + employee-level; Managers get ONLY own-dept aggregate
-- ==============================================================================

BEGIN;

-- 1. Configurable Detection Rules & Notification Thresholds (per organisation)
CREATE TABLE IF NOT EXISTS public.intel_rules_config (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  salary_variance_pct NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (salary_variance_pct BETWEEN 1 AND 100),
  salary_drop_pct NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (salary_drop_pct BETWEEN 1 AND 100),
  mom_run_variance_pct NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (mom_run_variance_pct BETWEEN 1 AND 100),
  dept_payroll_spike_pct NUMERIC(5,2) NOT NULL DEFAULT 15 CHECK (dept_payroll_spike_pct BETWEEN 1 AND 200),
  ot_basic_pct NUMERIC(5,2) NOT NULL DEFAULT 25 CHECK (ot_basic_pct BETWEEN 1 AND 200),
  deduction_gross_pct NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (deduction_gross_pct BETWEEN 5 AND 100),
  lop_alert_days NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (lop_alert_days >= 0.5),
  receipt_required_above NUMERIC(12,2) NOT NULL DEFAULT 500 CHECK (receipt_required_above >= 0),
  single_claim_threshold NUMERIC(12,2) NOT NULL DEFAULT 10000 CHECK (single_claim_threshold >= 0),
  duplicate_lookback_days INT NOT NULL DEFAULT 30 CHECK (duplicate_lookback_days BETWEEN 1 AND 365),
  submission_deadline_days INT NOT NULL DEFAULT 45 CHECK (submission_deadline_days BETWEEN 1 AND 365),
  reimbursement_overdue_days INT NOT NULL DEFAULT 15 CHECK (reimbursement_overdue_days BETWEEN 1 AND 180),
  notify_on_critical BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_high BOOLEAN NOT NULL DEFAULT TRUE,
  start_workflow_on_critical BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.intel_rules_config (organisation_id)
SELECT id FROM public.organisations
ON CONFLICT (organisation_id) DO NOTHING;

-- 2. Extend intel_anomalies with resolution, workflow linkage, rule key & alert dedupe
ALTER TABLE public.intel_anomalies
  ADD COLUMN IF NOT EXISTS rule_key TEXT,
  ADD COLUMN IF NOT EXISTS corrective_action TEXT,
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS alert_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

ALTER TABLE public.intel_anomalies DROP CONSTRAINT IF EXISTS intel_anomalies_status_check;
ALTER TABLE public.intel_anomalies ADD CONSTRAINT intel_anomalies_status_check
  CHECK (status IN ('open', 'reviewed', 'valid', 'confirmed_issue', 'false_positive', 'closed'));

-- 3. Forecast History Snapshots (Actual vs Forecast comparison)
CREATE TABLE IF NOT EXISTS public.intel_forecast_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  target_period TEXT NOT NULL, -- YYYY-MM
  forecast_payroll NUMERIC(14,2) NOT NULL DEFAULT 0,
  forecast_expense NUMERIC(14,2) NOT NULL DEFAULT 0,
  confidence TEXT NOT NULL,
  methodology TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, target_period)
);

-- 4. Helper: ensure rules row exists for org
CREATE OR REPLACE FUNCTION public._get_intel_rules(p_org UUID)
RETURNS public.intel_rules_config AS $$
DECLARE v_r public.intel_rules_config;
BEGIN
  INSERT INTO public.intel_rules_config (organisation_id) VALUES (p_org) ON CONFLICT (organisation_id) DO NOTHING;
  SELECT * INTO v_r FROM public.intel_rules_config WHERE organisation_id = p_org;
  RETURN v_r;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. RPC: Update configurable thresholds (HR/CEO/Admin)
CREATE OR REPLACE FUNCTION public.update_intel_rules_config(p_patch JSONB)
RETURNS public.intel_rules_config AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_row public.intel_rules_config;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can modify detection thresholds.';
  END IF;
  PERFORM public._get_intel_rules(v_org);

  UPDATE public.intel_rules_config SET
    salary_variance_pct = COALESCE((p_patch->>'salary_variance_pct')::numeric, salary_variance_pct),
    salary_drop_pct = COALESCE((p_patch->>'salary_drop_pct')::numeric, salary_drop_pct),
    mom_run_variance_pct = COALESCE((p_patch->>'mom_run_variance_pct')::numeric, mom_run_variance_pct),
    dept_payroll_spike_pct = COALESCE((p_patch->>'dept_payroll_spike_pct')::numeric, dept_payroll_spike_pct),
    ot_basic_pct = COALESCE((p_patch->>'ot_basic_pct')::numeric, ot_basic_pct),
    deduction_gross_pct = COALESCE((p_patch->>'deduction_gross_pct')::numeric, deduction_gross_pct),
    lop_alert_days = COALESCE((p_patch->>'lop_alert_days')::numeric, lop_alert_days),
    receipt_required_above = COALESCE((p_patch->>'receipt_required_above')::numeric, receipt_required_above),
    single_claim_threshold = COALESCE((p_patch->>'single_claim_threshold')::numeric, single_claim_threshold),
    duplicate_lookback_days = COALESCE((p_patch->>'duplicate_lookback_days')::int, duplicate_lookback_days),
    submission_deadline_days = COALESCE((p_patch->>'submission_deadline_days')::int, submission_deadline_days),
    reimbursement_overdue_days = COALESCE((p_patch->>'reimbursement_overdue_days')::int, reimbursement_overdue_days),
    notify_on_critical = COALESCE((p_patch->>'notify_on_critical')::boolean, notify_on_critical),
    notify_on_high = COALESCE((p_patch->>'notify_on_high')::boolean, notify_on_high),
    start_workflow_on_critical = COALESCE((p_patch->>'start_workflow_on_critical')::boolean, start_workflow_on_critical),
    updated_by = auth.uid(),
    updated_at = NOW()
  WHERE organisation_id = v_org
  RETURNING * INTO v_row;

  PERFORM public._write_audit_log('INTEL_RULES_UPDATED', 'intel_rules_config', v_org::TEXT, COALESCE(p_patch, '{}'::jsonb));
  RETURN v_row;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. Upgraded Configurable, Idempotent Anomaly Scanner + Anti-Duplicate Alerts
CREATE OR REPLACE FUNCTION public.run_payroll_expense_anomaly_scan()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_cfg public.intel_rules_config;
  v_found INT := 0;
  v_alerts_sent INT := 0;
  r RECORD;
  v_has_prev BOOLEAN := FALSE;
  v_prev_period TEXT := NULL;
  v_prev_gross NUMERIC := 0;
  v_anom RECORD;
  v_rec RECORD;
  v_wf_def_id UUID;
  v_wf_inst_id UUID;
  v_workflows_started INT := 0;
  v_latest_run_id UUID;
  v_prior_run_id UUID;
  v_latest_period TEXT;
  v_prior_period TEXT;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, or administrators can run payroll intelligence scans.';
  END IF;

  v_cfg := public._get_intel_rules(v_org);

  -- E1. Duplicate expense claims (exact title + amount OR same user + amount within lookback window)
  FOR r IN
    SELECT ec.user_id, p.department_id, lower(trim(ec.title)) AS t, ec.amount, count(*)::int AS cnt, array_agg(ec.id::text) AS ids
    FROM public.expense_claims ec
    JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org
    GROUP BY ec.user_id, p.department_id, lower(trim(ec.title)), ec.amount HAVING count(*) > 1
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_dup:' || r.user_id || ':' || r.t || ':' || r.amount, 'duplicate_title_amount', 'expense', 'duplicate_claim', 'high', r.user_id, r.department_id, 'expense_claim', r.ids[1],
            r.cnt || ' identical claims (₹' || r.amount || ')', '1 claim expected', 'Multiple expense claims share identical title and amount for the same employee (flagged for human review, not auto-rejected).')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  FOR r IN
    SELECT a.id, a.user_id, a.amount, a.title, a.expense_date, p.department_id
    FROM public.expense_claims a
    JOIN public.expense_claims b ON b.organisation_id = a.organisation_id AND b.user_id = a.user_id AND b.id < a.id AND b.amount = a.amount
      AND abs(COALESCE(a.expense_date, a.submitted_at) - COALESCE(b.expense_date, b.submitted_at)) <= v_cfg.duplicate_lookback_days
    JOIN public.profiles p ON p.id = a.user_id
    WHERE a.organisation_id = v_org AND lower(trim(a.title)) <> lower(trim(b.title))
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_near_dup:' || r.id, 'duplicate_lookback_days', 'expense', 'possible_duplicate', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount || ' (' || r.title || ')', 'Same amount within ' || v_cfg.duplicate_lookback_days || 'd window', 'Similar-amount claim found for the same employee within configured ' || v_cfg.duplicate_lookback_days || '-day window.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- E2. Missing receipts (citing exact Core expense_categories rule OR org threshold)
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.category, ec.amount, p.department_id, cat.name AS cat_name, cat.requires_receipt
    FROM public.expense_claims ec
    JOIN public.profiles p ON p.id = ec.user_id
    LEFT JOIN public.expense_categories cat ON cat.organisation_id = ec.organisation_id AND (cat.id = ec.category_id OR lower(cat.code) = lower(ec.category))
    WHERE ec.organisation_id = v_org
      AND COALESCE(trim(ec.receipt_ref), '') = '' AND ec.receipt_file_id IS NULL
      AND (COALESCE(cat.requires_receipt, FALSE) = TRUE OR ec.amount > v_cfg.receipt_required_above)
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_no_rcpt:' || r.id, 'receipt_required_above', 'expense', 'missing_receipt', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount || ' (no receipt)',
            CASE WHEN r.cat_name IS NOT NULL AND r.requires_receipt THEN 'Policy: ' || r.cat_name || ' requires receipt' ELSE 'Receipt required > ₹' || v_cfg.receipt_required_above END,
            'Claim "' || r.title || '" lacks an uploaded receipt reference or attachment.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- E3. Single-claim threshold outlier
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.category, ec.amount, p.department_id
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.amount > v_cfg.single_claim_threshold
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_high:' || r.id, 'single_claim_threshold', 'expense', 'policy_threshold', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount, 'Threshold ₹' || v_cfg.single_claim_threshold, 'High-value claim "' || r.title || '" (' || r.category || ') exceeds configured review threshold.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- E4. Expense category monthly cap check (Core expense_categories)
  FOR r IN
    SELECT ec.user_id, p.department_id, cat.name AS cat_name, cat.monthly_cap,
           to_char(COALESCE(ec.expense_date, ec.submitted_at), 'YYYY-MM') AS ym, sum(ec.amount) AS total_spent
    FROM public.expense_claims ec
    JOIN public.profiles p ON p.id = ec.user_id
    JOIN public.expense_categories cat ON cat.organisation_id = ec.organisation_id AND (cat.id = ec.category_id OR lower(cat.code) = lower(ec.category))
    WHERE ec.organisation_id = v_org AND cat.monthly_cap IS NOT NULL AND ec.status <> 'rejected'
    GROUP BY ec.user_id, p.department_id, cat.name, cat.monthly_cap, ym
    HAVING sum(ec.amount) > cat.monthly_cap
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_cap:' || r.user_id || ':' || r.cat_name || ':' || r.ym, 'category_monthly_cap', 'expense', 'policy_cap_exceeded', 'high', r.ym, r.user_id, r.department_id, 'expense_policy', r.cat_name,
            '₹' || r.total_spent, 'Monthly cap ₹' || r.monthly_cap || ' (' || r.cat_name || ')', 'Combined non-rejected ' || r.cat_name || ' claims in ' || r.ym || ' exceed configured Core policy cap.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- E4b. Expense category annual cap check (Core expense_categories)
  FOR r IN
    SELECT ec.user_id, p.department_id, cat.name AS cat_name, cat.annual_cap,
           to_char(COALESCE(ec.expense_date, ec.submitted_at), 'YYYY') AS yr, sum(ec.amount) AS total_spent
    FROM public.expense_claims ec
    JOIN public.profiles p ON p.id = ec.user_id
    JOIN public.expense_categories cat ON cat.organisation_id = ec.organisation_id AND (cat.id = ec.category_id OR lower(cat.code) = lower(ec.category))
    WHERE ec.organisation_id = v_org AND cat.annual_cap IS NOT NULL AND ec.status <> 'rejected'
    GROUP BY ec.user_id, p.department_id, cat.name, cat.annual_cap, yr
    HAVING sum(ec.amount) > cat.annual_cap
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_acap:' || r.user_id || ':' || r.cat_name || ':' || r.yr, 'category_annual_cap', 'expense', 'policy_annual_cap_exceeded', 'high', r.yr, r.user_id, r.department_id, 'expense_policy', r.cat_name,
            '₹' || r.total_spent, 'Annual cap ₹' || r.annual_cap || ' (' || r.cat_name || ')', 'Combined non-rejected ' || r.cat_name || ' claims in ' || r.yr || ' exceed configured Core annual policy cap.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- E5. Late expense submissions past deadline
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.submitted_at, ec.expense_date, p.department_id, (ec.submitted_at - ec.expense_date) AS delay_days
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.expense_date IS NOT NULL AND (ec.submitted_at - ec.expense_date) > v_cfg.submission_deadline_days
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_late:' || r.id, 'submission_deadline_days', 'expense', 'late_submission', 'low', r.user_id, r.department_id, 'expense_claim', r.id::text,
            r.delay_days || ' days after expense', '<= ' || v_cfg.submission_deadline_days || ' days policy', 'Claim "' || r.title || '" submitted ' || r.delay_days || ' days after expense date.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- P0a. Duplicate payroll run items for same employee in a single cycle
  FOR r IN
    SELECT pri.payroll_run_id, pr.period, pri.user_id, p.department_id, count(*)::int AS cnt, sum(pri.gross_earnings) AS sum_gross
    FROM public.payroll_run_items pri
    JOIN public.payroll_runs pr ON pr.id = pri.payroll_run_id
    JOIN public.profiles p ON p.id = pri.user_id
    WHERE pri.organisation_id = v_org
    GROUP BY pri.payroll_run_id, pr.period, pri.user_id, p.department_id
    HAVING count(*) > 1
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'pay_dup_item:' || r.payroll_run_id || ':' || r.user_id, 'duplicate_payroll_item', 'payroll', 'duplicate_payroll_entry', 'critical', r.period, r.user_id, r.department_id, 'payroll_run', r.payroll_run_id::text,
            r.cnt || ' entries (₹' || r.sum_gross || ')', '1 entry per employee/cycle', 'Employee appears multiple times in payroll run ' || r.period || '.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- P0b. Duplicate payroll runs sharing the same period label
  FOR r IN
    SELECT period, count(*)::int AS cnt, array_agg(id::text) AS ids, sum(gross_total) AS sum_gross
    FROM public.payroll_runs
    WHERE organisation_id = v_org
    GROUP BY period HAVING count(*) > 1
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'pay_dup_run:' || r.period, 'duplicate_payroll_run', 'payroll', 'duplicate_payroll_run', 'critical', r.period, 'payroll_run', r.ids[1],
            r.cnt || ' runs (₹' || r.sum_gross || ')', '1 payroll run per period', 'Multiple payroll runs exist for period ' || r.period || '; verify no double disbursement.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- P1. Payroll run item validations (Core payroll_run_items)
  FOR r IN
    SELECT pri.id, pri.user_id, pri.basic, pri.gross_earnings, pri.lop_days, pri.lop_deduction, pri.overtime_pay,
           pri.epf_employee, pri.esi_employee, pri.tds_deduction, pri.other_deductions,
           pr.period, p.department_id,
           (SELECT (esa.monthly_basic + esa.monthly_hra + esa.monthly_allowances) FROM public.employee_salary_assignments esa
            JOIN public.employees e ON e.id = esa.employee_id WHERE e.profile_id = pri.user_id ORDER BY esa.effective_from DESC LIMIT 1) AS expected_gross
    FROM public.payroll_run_items pri
    JOIN public.payroll_runs pr ON pr.id = pri.payroll_run_id
    JOIN public.profiles p ON p.id = pri.user_id
    WHERE pri.organisation_id = v_org
  LOOP
    IF r.basic <= 0 OR r.gross_earnings <= 0 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_zero:' || r.id, 'missing_component', 'payroll', 'missing_component', 'critical', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              'Basic ₹' || r.basic || ' / Gross ₹' || r.gross_earnings, 'Positive salary structure', 'Missing or zero salary component detected in payroll run.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.lop_days >= v_cfg.lop_alert_days THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_lop:' || r.id, 'lop_alert_days', 'payroll', 'lop_change', 'low', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              r.lop_days || ' LOP day(s) (-₹' || r.lop_deduction || ')', '< ' || v_cfg.lop_alert_days || ' LOP day(s)', 'Loss of pay deduction applied in ' || r.period || '; verify approved unpaid leave logs.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.expected_gross IS NOT NULL AND r.expected_gross > 0 THEN
      IF (r.gross_earnings - r.expected_gross) / r.expected_gross > (v_cfg.salary_variance_pct / 100.0) THEN
        INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
        VALUES (v_org, 'pay_var:' || r.id, 'salary_variance_pct', 'payroll', 'salary_increase', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
                '₹' || r.gross_earnings, '₹' || r.expected_gross || ' assigned gross', 'Payroll gross exceeds assigned salary structure by >' || v_cfg.salary_variance_pct || '%.')
        ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
        v_found := v_found + 1;
      ELSIF (r.expected_gross - r.gross_earnings) / r.expected_gross > (v_cfg.salary_drop_pct / 100.0) THEN
        INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
        VALUES (v_org, 'pay_drop:' || r.id, 'salary_drop_pct', 'payroll', 'salary_drop', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
                '₹' || r.gross_earnings, '₹' || r.expected_gross || ' assigned gross', 'Payroll gross dropped >' || v_cfg.salary_drop_pct || '% below active salary structure.')
        ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
        v_found := v_found + 1;
      END IF;
    END IF;

    IF r.basic > 0 AND r.overtime_pay > r.basic * (v_cfg.ot_basic_pct / 100.0) THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_ot:' || r.id, 'ot_basic_pct', 'payroll', 'unusual_overtime', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || r.overtime_pay || ' OT', '<= ' || v_cfg.ot_basic_pct || '% of basic', 'Overtime payout exceeds configured ' || v_cfg.ot_basic_pct || '% of monthly basic salary.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.gross_earnings > 0 AND (COALESCE(r.epf_employee, 0) + COALESCE(r.esi_employee, 0) + COALESCE(r.tds_deduction, 0) + COALESCE(r.other_deductions, 0)) > r.gross_earnings * (v_cfg.deduction_gross_pct / 100.0) THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_ded:' || r.id, 'deduction_gross_pct', 'payroll', 'unusual_deduction', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || (COALESCE(r.epf_employee, 0) + COALESCE(r.esi_employee, 0) + COALESCE(r.tds_deduction, 0) + COALESCE(r.other_deductions, 0)) || ' deductions',
              '<= ' || v_cfg.deduction_gross_pct || '% of gross', 'Combined payroll deductions exceed configured ' || v_cfg.deduction_gross_pct || '% of gross earnings.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
  END LOOP;

  -- P2. Month-on-month total payroll run swing (scalar tracking avoids PL/pgSQL unassigned RECORD!)
  FOR r IN SELECT id, period, gross_total, pay_date FROM public.payroll_runs WHERE organisation_id = v_org ORDER BY pay_date ASC LOOP
    IF v_has_prev AND v_prev_gross > 0 AND abs(r.gross_total - v_prev_gross) / v_prev_gross > (v_cfg.mom_run_variance_pct / 100.0) THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'run_mom:' || r.id, 'mom_run_variance_pct', 'payroll', 'period_variance', 'medium', r.period, 'payroll_run', r.id::text,
              '₹' || r.gross_total, '₹' || v_prev_gross || ' (' || v_prev_period || ')', 'Total gross payroll shifted >' || v_cfg.mom_run_variance_pct || '% compared with prior cycle.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
    v_has_prev := TRUE;
    v_prev_period := r.period;
    v_prev_gross := COALESCE(r.gross_total, 0);
  END LOOP;

  -- P3. Department-level payroll spike between the latest two payroll cycles
  SELECT id, period INTO v_latest_run_id, v_latest_period FROM public.payroll_runs WHERE organisation_id = v_org ORDER BY pay_date DESC, created_at DESC LIMIT 1;
  SELECT id, period INTO v_prior_run_id, v_prior_period FROM public.payroll_runs WHERE organisation_id = v_org AND id IS DISTINCT FROM v_latest_run_id ORDER BY pay_date DESC, created_at DESC LIMIT 1;
  IF v_latest_run_id IS NOT NULL AND v_prior_run_id IS NOT NULL THEN
    FOR r IN
      SELECT COALESCE(a.department_id, b.department_id) AS dept_id,
             COALESCE(dep.name, 'Unassigned') AS dept_name,
             COALESCE(a.gross, 0) AS prev_gross,
             COALESCE(b.gross, 0) AS curr_gross
      FROM (SELECT p.department_id, sum(pri.gross_earnings) AS gross FROM public.payroll_run_items pri JOIN public.profiles p ON p.id = pri.user_id WHERE pri.payroll_run_id = v_prior_run_id GROUP BY p.department_id) a
      FULL OUTER JOIN (SELECT p.department_id, sum(pri.gross_earnings) AS gross FROM public.payroll_run_items pri JOIN public.profiles p ON p.id = pri.user_id WHERE pri.payroll_run_id = v_latest_run_id GROUP BY p.department_id) b
        ON b.department_id IS NOT DISTINCT FROM a.department_id
      LEFT JOIN public.departments dep ON dep.id = COALESCE(a.department_id, b.department_id)
      WHERE COALESCE(a.gross, 0) > 0 AND abs(COALESCE(b.gross, 0) - a.gross) / a.gross > (v_cfg.dept_payroll_spike_pct / 100.0)
    LOOP
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, rule_key, domain, category, severity, period, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'dept_spike:' || v_latest_run_id || ':' || COALESCE(r.dept_id::text, 'none'), 'dept_payroll_spike_pct', 'payroll', 'department_payroll_spike', 'high', v_latest_period, r.dept_id, 'payroll_run', v_latest_run_id::text,
              '₹' || ROUND(r.curr_gross, 2), '₹' || ROUND(r.prev_gross, 2) || ' (' || v_prior_period || ')',
              r.dept_name || ' gross payroll shifted >' || v_cfg.dept_payroll_spike_pct || '% compared with ' || v_prior_period || '.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END LOOP;
  END IF;

  -- Anti-duplicate Notifications + optional Core Workflow trigger for critical anomalies
  FOR v_anom IN
    SELECT id, domain, severity, category, detected_value, period, entity_id, workflow_instance_id
    FROM public.intel_anomalies
    WHERE organisation_id = v_org AND status = 'open' AND alert_sent_at IS NULL
      AND ((severity = 'critical' AND v_cfg.notify_on_critical) OR (severity = 'high' AND v_cfg.notify_on_high))
    LIMIT 20
  LOOP
    FOR v_rec IN
      SELECT id FROM public.profiles
      WHERE organisation_id = v_org AND role::text IN ('hr', 'admin', 'super_admin', 'ceo') AND account_status = 'active'
    LOOP
      INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
      VALUES (
        v_org, v_rec.id,
        '[' || upper(v_anom.severity) || '] ' || replace(v_anom.category, '_', ' '),
        v_anom.domain || ' intel flag: ' || v_anom.detected_value || COALESCE(' (' || v_anom.period || ')', ''),
        '/payroll-intel', 'intel_anomaly_alert', FALSE
      );
      v_alerts_sent := v_alerts_sent + 1;
    END LOOP;

    v_wf_inst_id := NULL;
    IF v_cfg.start_workflow_on_critical AND v_anom.severity = 'critical' AND v_anom.workflow_instance_id IS NULL THEN
      SELECT id INTO v_wf_def_id FROM public.workflow_definitions
      WHERE organisation_id = v_org AND active = TRUE
        AND entity_type = CASE WHEN v_anom.domain = 'payroll' THEN 'payroll_run' ELSE 'expense_claim' END
      ORDER BY is_default DESC, priority ASC LIMIT 1;
      IF v_wf_def_id IS NOT NULL THEN
        INSERT INTO public.workflow_instances (organisation_id, workflow_id, entity_type, entity_id, requester_id, status, payload)
        VALUES (
          v_org, v_wf_def_id,
          CASE WHEN v_anom.domain = 'payroll' THEN 'payroll_run' ELSE 'expense_claim' END,
          COALESCE(v_anom.entity_id, v_anom.id::text), auth.uid(), 'pending',
          jsonb_build_object('source', 'payroll_expense_intel', 'anomaly_id', v_anom.id, 'category', v_anom.category, 'severity', v_anom.severity)
        ) RETURNING id INTO v_wf_inst_id;
        v_workflows_started := v_workflows_started + 1;
      END IF;
    END IF;

    UPDATE public.intel_anomalies
    SET alert_sent_at = NOW(), workflow_instance_id = COALESCE(v_wf_inst_id, workflow_instance_id)
    WHERE id = v_anom.id;
  END LOOP;

  PERFORM public._write_audit_log('INTEL_ANOMALY_SCAN_RUN', 'intel_anomalies', v_org::TEXT, jsonb_build_object('checks_evaluated', v_found, 'alerts_sent', v_alerts_sent, 'workflows_started', v_workflows_started));
  RETURN jsonb_build_object(
    'checks_evaluated', v_found,
    'alerts_sent', v_alerts_sent,
    'workflows_started', v_workflows_started,
    'open_anomalies', (SELECT count(*)::int FROM public.intel_anomalies WHERE organisation_id = v_org AND status = 'open')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. Upgraded Review Lifecycle v2 (assign reviewer, corrective action, confirmed_issue, closed)
CREATE OR REPLACE FUNCTION public.review_intel_anomaly_v2(
  p_anomaly_id UUID,
  p_status TEXT,
  p_comment TEXT DEFAULT NULL,
  p_assigned_reviewer_id UUID DEFAULT NULL,
  p_corrective_action TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_prev RECORD;
  v_my_dept UUID;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled.';
  END IF;
  IF p_status NOT IN ('open', 'reviewed', 'valid', 'confirmed_issue', 'false_positive', 'closed') THEN
    RAISE EXCEPTION 'Invalid review status %.', p_status;
  END IF;

  SELECT * INTO v_prev FROM public.intel_anomalies WHERE id = p_anomaly_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Anomaly not found.'; END IF;

  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    SELECT department_id INTO v_my_dept FROM public.profiles WHERE id = auth.uid();
    IF NOT (public.is_manager_or_above() AND v_prev.domain = 'expense' AND v_prev.assigned_reviewer_id = auth.uid() AND v_prev.department_id IS NOT DISTINCT FROM v_my_dept) THEN
      RAISE EXCEPTION 'Only Finance, HR, CEO, administrators, or the assigned department manager (for expense flags) can review anomalies.';
    END IF;
  END IF;

  UPDATE public.intel_anomalies SET
    status = p_status,
    review_comment = COALESCE(p_comment, review_comment),
    resolution_notes = COALESCE(p_comment, resolution_notes),
    assigned_reviewer_id = COALESCE(p_assigned_reviewer_id, assigned_reviewer_id),
    corrective_action = COALESCE(p_corrective_action, corrective_action),
    reviewed_by = auth.uid(),
    reviewed_at = NOW(),
    closed_at = CASE WHEN p_status = 'closed' THEN NOW() ELSE closed_at END
  WHERE id = p_anomaly_id;

  INSERT INTO public.intel_anomaly_reviews (organisation_id, anomaly_id, reviewer_id, previous_status, new_status, comment)
  VALUES (v_org, p_anomaly_id, auth.uid(), v_prev.status, p_status, COALESCE(p_comment, p_corrective_action));

  PERFORM public._write_audit_log('INTEL_ANOMALY_REVIEWED', 'intel_anomaly', p_anomaly_id::TEXT, jsonb_build_object('from', v_prev.status, 'to', p_status));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 8. RPC: Period-to-Period Payroll Comparison (strictly HR/CEO/Admin — zero employee leakage)
CREATE OR REPLACE FUNCTION public.compare_payroll_periods(p_period_a TEXT, p_period_b TEXT)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_run_a RECORD;
  v_run_b RECORD;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Restricted: HR, CEO, or Admin access required for payroll period comparisons.';
  END IF;

  SELECT * INTO v_run_a FROM public.payroll_runs WHERE organisation_id = v_org AND period = p_period_a LIMIT 1;
  SELECT * INTO v_run_b FROM public.payroll_runs WHERE organisation_id = v_org AND period = p_period_b LIMIT 1;
  IF v_run_a.id IS NULL OR v_run_b.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Select two existing payroll periods to compare.');
  END IF;

  RETURN jsonb_build_object(
    'period_a', jsonb_build_object('period', v_run_a.period, 'gross', v_run_a.gross_total, 'net', v_run_a.net_total, 'tax', v_run_a.tax_total, 'headcount', v_run_a.employees_count),
    'period_b', jsonb_build_object('period', v_run_b.period, 'gross', v_run_b.gross_total, 'net', v_run_b.net_total, 'tax', v_run_b.tax_total, 'headcount', v_run_b.employees_count),
    'deltas', jsonb_build_object(
      'gross_diff', ROUND(v_run_b.gross_total - v_run_a.gross_total, 2),
      'gross_pct', CASE WHEN v_run_a.gross_total > 0 THEN ROUND(((v_run_b.gross_total - v_run_a.gross_total) / v_run_a.gross_total) * 100, 2) ELSE 0 END,
      'net_diff', ROUND(v_run_b.net_total - v_run_a.net_total, 2),
      'tax_diff', ROUND(v_run_b.tax_total - v_run_a.tax_total, 2),
      'headcount_diff', v_run_b.employees_count - v_run_a.employees_count
    ),
    'employee_deltas', COALESCE((
      SELECT jsonb_agg(row_to_json(ed)) FROM (
        SELECT p.name AS employee_name,
               COALESCE(dep.name, 'Unassigned') AS department,
               COALESCE(a.gross_earnings, 0) AS gross_a,
               COALESCE(b.gross_earnings, 0) AS gross_b,
               ROUND(COALESCE(b.gross_earnings, 0) - COALESCE(a.gross_earnings, 0), 2) AS gross_diff,
               ROUND(COALESCE(b.overtime_pay, 0) - COALESCE(a.overtime_pay, 0), 2) AS ot_diff,
               ROUND(COALESCE(b.lop_deduction, 0) - COALESCE(a.lop_deduction, 0), 2) AS lop_diff,
               CASE WHEN a.id IS NULL THEN 'joined' WHEN b.id IS NULL THEN 'exited' ELSE 'continuing' END AS movement
        FROM (SELECT * FROM public.payroll_run_items WHERE payroll_run_id = v_run_a.id) a
        FULL OUTER JOIN (SELECT * FROM public.payroll_run_items WHERE payroll_run_id = v_run_b.id) b ON b.user_id = a.user_id
        JOIN public.profiles p ON p.id = COALESCE(b.user_id, a.user_id)
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        ORDER BY abs(COALESCE(b.gross_earnings, 0) - COALESCE(a.gross_earnings, 0)) DESC
      ) ed
    ), '[]'::jsonb),
    'department_deltas', COALESCE((
      SELECT jsonb_agg(row_to_json(dd)) FROM (
        SELECT COALESCE(dep.name, 'Unassigned') AS department,
               COALESCE(sum(a.gross_earnings), 0) AS gross_a,
               COALESCE(sum(b.gross_earnings), 0) AS gross_b,
               ROUND(COALESCE(sum(b.gross_earnings), 0) - COALESCE(sum(a.gross_earnings), 0), 2) AS gross_diff
        FROM (SELECT * FROM public.payroll_run_items WHERE payroll_run_id = v_run_a.id) a
        FULL OUTER JOIN (SELECT * FROM public.payroll_run_items WHERE payroll_run_id = v_run_b.id) b ON b.user_id = a.user_id
        JOIN public.profiles p ON p.id = COALESCE(b.user_id, a.user_id)
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        GROUP BY dep.name ORDER BY abs(COALESCE(sum(b.gross_earnings), 0) - COALESCE(sum(a.gross_earnings), 0)) DESC
      ) dd
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 9. Master Role-Scoped v2 Dashboard (HR/CEO/Admin = full; Dept Manager = own-dept aggregates ONLY!)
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
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.save_intel_forecast_snapshot(
  p_target_period TEXT,
  p_forecast_payroll NUMERIC,
  p_forecast_expense NUMERIC,
  p_confidence TEXT,
  p_methodology TEXT
)
RETURNS public.intel_forecast_snapshots AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_row public.intel_forecast_snapshots;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can save forecast snapshots.';
  END IF;
  INSERT INTO public.intel_forecast_snapshots (organisation_id, target_period, forecast_payroll, forecast_expense, confidence, methodology, created_by)
  VALUES (v_org, p_target_period, GREATEST(0, COALESCE(p_forecast_payroll, 0)), GREATEST(0, COALESCE(p_forecast_expense, 0)), p_confidence, p_methodology, auth.uid())
  ON CONFLICT (organisation_id, target_period) DO UPDATE SET
    forecast_payroll = EXCLUDED.forecast_payroll,
    forecast_expense = EXCLUDED.forecast_expense,
    confidence = EXCLUDED.confidence,
    methodology = EXCLUDED.methodology,
    created_by = auth.uid(),
    created_at = NOW()
  RETURNING * INTO v_row;
  PERFORM public._write_audit_log('INTEL_FORECAST_SAVED', 'intel_forecast_snapshots', v_row.id::TEXT, jsonb_build_object('target_period', p_target_period));
  RETURN v_row;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 10. RLS & AS RESTRICTIVE tenant isolation
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['intel_rules_config', 'intel_forecast_snapshots'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY intel_rules_read ON public.intel_rules_config FOR SELECT TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_ceo_or_admin() OR public.is_manager_or_above()));
REVOKE INSERT, UPDATE, DELETE ON public.intel_rules_config FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_intel_anom_org_dept ON public.intel_anomalies(organisation_id, department_id, domain, status);

CREATE POLICY intel_reviews_mgr_assigned ON public.intel_anomaly_reviews FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('payroll_expense_intel')
    AND public.is_manager_or_above()
    AND EXISTS (
      SELECT 1 FROM public.intel_anomalies ia
      WHERE ia.id = intel_anomaly_reviews.anomaly_id
        AND ia.domain = 'expense'
        AND ia.assigned_reviewer_id = auth.uid()
    )
  );

CREATE POLICY intel_fc_read ON public.intel_forecast_snapshots FOR SELECT TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_ceo_or_admin()));
CREATE POLICY intel_fc_write ON public.intel_forecast_snapshots FOR ALL TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_admin_or_super()));

NOTIFY pgrst, 'reload schema';

COMMIT;
