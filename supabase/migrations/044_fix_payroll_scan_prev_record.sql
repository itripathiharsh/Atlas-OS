-- ==============================================================================
-- 044_fix_payroll_scan_prev_record.sql
-- Fixes PL/pgSQL unassigned RECORD access (`v_prev.id`) inside
-- public.run_payroll_expense_anomaly_scan() when iterating payroll_runs.
-- Uses explicit v_has_prev / scalar columns instead of unassigned RECORD check.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.run_payroll_expense_anomaly_scan()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_found INT := 0;
  r RECORD;
  v_has_prev BOOLEAN := FALSE;
  v_prev_period TEXT := NULL;
  v_prev_gross NUMERIC := 0;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, or administrators can run payroll intelligence scans.';
  END IF;

  -- 1. Duplicate expense claims (same user + lowercase title + amount)
  FOR r IN
    SELECT user_id, lower(trim(title)) AS t, amount, count(*)::int AS cnt, array_agg(id::text) AS ids
    FROM public.expense_claims
    WHERE organisation_id = v_org
    GROUP BY user_id, lower(trim(title)), amount
    HAVING count(*) > 1
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_dup:' || r.user_id || ':' || r.t || ':' || r.amount, 'expense', 'duplicate_claim', 'high', r.user_id, 'expense_claim', r.ids[1],
            r.cnt || ' identical claims (₹' || r.amount || ')', '1 claim expected', 'Multiple expense claims share identical title and amount for the same employee.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 2. Missing receipts (> INR 500 without receipt_ref or receipt_file_id)
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.amount, p.department_id
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.amount > 500 AND COALESCE(trim(ec.receipt_ref), '') = '' AND ec.receipt_file_id IS NULL
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_no_rcpt:' || r.id, 'expense', 'missing_receipt', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount || ' (no receipt)', 'Receipt required above ₹500', 'Claim "' || r.title || '" exceeds ₹500 without an attached receipt reference.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 3. Expense outlier (> ₹10,000 single claim)
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.category, ec.amount, p.department_id
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.amount > 10000
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_high:' || r.id, 'expense', 'policy_threshold', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount, '₹10,000 single-claim review threshold', 'High-value claim "' || r.title || '" (' || r.category || ') merits manual review.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 4. Payroll LOP & component anomalies from Core payroll_run_items
  FOR r IN
    SELECT pri.id, pri.user_id, pri.basic, pri.gross_earnings, pri.lop_days, pri.lop_deduction, pri.overtime_pay,
           pr.period, p.department_id,
           (SELECT (esa.monthly_basic + esa.monthly_hra + esa.monthly_allowances) FROM public.employee_salary_assignments esa
            JOIN public.employees e ON e.id = esa.employee_id WHERE e.profile_id = pri.user_id ORDER BY esa.effective_from DESC LIMIT 1) AS expected_gross
    FROM public.payroll_run_items pri
    JOIN public.payroll_runs pr ON pr.id = pri.payroll_run_id
    JOIN public.profiles p ON p.id = pri.user_id
    WHERE pri.organisation_id = v_org
  LOOP
    IF r.basic <= 0 OR r.gross_earnings <= 0 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_zero:' || r.id, 'payroll', 'missing_component', 'critical', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              'Basic ₹' || r.basic || ' / Gross ₹' || r.gross_earnings, 'Positive salary structure', 'Missing or zero salary component detected in payroll run.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.lop_days > 0 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_lop:' || r.id, 'payroll', 'lop_change', 'low', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              r.lop_days || ' LOP day(s) (-₹' || r.lop_deduction || ')', '0 LOP days baseline', 'Loss of pay deduction applied in ' || r.period || '; verify approved unpaid leave logs.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.expected_gross IS NOT NULL AND r.expected_gross > 0 AND abs(r.gross_earnings - r.expected_gross) / r.expected_gross > 0.10 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_var:' || r.id, 'payroll', 'salary_variance', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || r.gross_earnings, '₹' || r.expected_gross || ' assigned gross', 'Payroll gross differs by >10% from active salary structure assignment.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.basic > 0 AND r.overtime_pay > r.basic * 0.25 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_ot:' || r.id, 'payroll', 'unusual_overtime', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || r.overtime_pay || ' OT', '<= 25% of basic', 'Overtime payout exceeds 25% of monthly basic salary.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
  END LOOP;

  -- 5. Month-on-month total payroll run swing (> 10%)
  FOR r IN SELECT id, period, gross_total, pay_date FROM public.payroll_runs WHERE organisation_id = v_org ORDER BY pay_date ASC LOOP
    IF v_has_prev AND v_prev_gross > 0 AND abs(r.gross_total - v_prev_gross) / v_prev_gross > 0.10 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'run_mom:' || r.id, 'payroll', 'period_variance', 'medium', r.period, 'payroll_run', r.id::text,
              '₹' || r.gross_total, '₹' || v_prev_gross || ' (' || v_prev_period || ')', 'Total gross payroll shifted >10% compared with prior cycle.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
    v_has_prev := TRUE;
    v_prev_period := r.period;
    v_prev_gross := COALESCE(r.gross_total, 0);
  END LOOP;

  PERFORM public._write_audit_log('INTEL_ANOMALY_SCAN_RUN', 'intel_anomalies', v_org::TEXT, jsonb_build_object('checks_evaluated', v_found));
  RETURN jsonb_build_object(
    'checks_evaluated', v_found,
    'open_anomalies', (SELECT count(*)::int FROM public.intel_anomalies WHERE organisation_id = v_org AND status = 'open')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

NOTIFY pgrst, 'reload schema';

COMMIT;
