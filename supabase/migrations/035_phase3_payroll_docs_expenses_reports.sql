-- ==============================================================================
-- 035_phase3_payroll_docs_expenses_reports.sql
-- Phase 3: Server-Side Payroll Engine, Versioned Statutory Rules, F&F,
--          Document Vault & Policy Acknowledgements, Expenses, Report Schedules
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Salary Structures & Versioned Statutory Rules (PAY-6.1..6.5)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salary_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (component_type IN ('earning', 'deduction', 'employer_contribution')),
  calc_mode TEXT NOT NULL DEFAULT 'fixed' CHECK (calc_mode IN ('fixed', 'pct_of_ctc', 'pct_of_basic', 'pct_of_gross')),
  default_value NUMERIC(12,4) NOT NULL DEFAULT 0,
  taxable BOOLEAN NOT NULL DEFAULT TRUE,
  pf_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  esi_applicable BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.salary_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  basic_pct NUMERIC(5,2) NOT NULL DEFAULT 40.00,
  hra_pct_of_basic NUMERIC(5,2) NOT NULL DEFAULT 50.00,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employee_salary_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  structure_id UUID REFERENCES public.salary_structures(id) ON DELETE SET NULL,
  annual_ctc NUMERIC(14,2) NOT NULL CHECK (annual_ctc >= 0),
  monthly_basic NUMERIC(12,2) NOT NULL CHECK (monthly_basic >= 0),
  monthly_hra NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_fixed_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  reason TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS public.statutory_rule_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  country CHAR(2) NOT NULL DEFAULT 'IN',
  state TEXT NOT NULL DEFAULT 'ALL',
  rule_type TEXT NOT NULL CHECK (rule_type IN ('pf', 'esi', 'pt', 'tds_new', 'tds_old')),
  version_label TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  config JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Extend payroll_runs & create payroll_run_items + fnf_settlements
ALTER TABLE public.payroll_runs
  ADD COLUMN IF NOT EXISTS legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS period_start DATE,
  ADD COLUMN IF NOT EXISTS period_end DATE,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.payroll_run_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  days_in_period NUMERIC(5,2) NOT NULL DEFAULT 30,
  lop_days NUMERIC(5,2) NOT NULL DEFAULT 0,
  basic NUMERIC(12,2) NOT NULL DEFAULT 0,
  hra NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
  overtime_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
  reimbursements NUMERIC(12,2) NOT NULL DEFAULT 0,
  arrears NUMERIC(12,2) NOT NULL DEFAULT 0,
  bonus NUMERIC(12,2) NOT NULL DEFAULT 0,
  gross_earnings NUMERIC(12,2) NOT NULL DEFAULT 0,
  lop_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
  epf_employee NUMERIC(12,2) NOT NULL DEFAULT 0,
  epf_employer NUMERIC(12,2) NOT NULL DEFAULT 0,
  esi_employee NUMERIC(12,2) NOT NULL DEFAULT 0,
  esi_employer NUMERIC(12,2) NOT NULL DEFAULT 0,
  pt_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
  tds_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
  other_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
  components_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payroll_run_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.fnf_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  last_working_date DATE NOT NULL,
  pending_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  leave_encashment NUMERIC(12,2) NOT NULL DEFAULT 0,
  gratuity NUMERIC(12,2) NOT NULL DEFAULT 0,
  reimbursements NUMERIC(12,2) NOT NULL DEFAULT 0,
  notice_recovery NUMERIC(12,2) NOT NULL DEFAULT 0,
  other_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid')),
  notes TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Guard payroll_run_items & payslips once payroll run is locked/disbursed
CREATE OR REPLACE FUNCTION public.prevent_locked_payroll_item_mutation()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
  v_locked TIMESTAMPTZ;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.payroll_run_id IS NOT NULL THEN
    SELECT status, locked_at INTO v_status, v_locked FROM public.payroll_runs WHERE id = OLD.payroll_run_id;
    IF v_status = 'disbursed' OR v_locked IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot modify or delete items of a locked or disbursed payroll run.';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_payroll_run_items_lock ON public.payroll_run_items;
CREATE TRIGGER trg_payroll_run_items_lock
  BEFORE UPDATE OR DELETE ON public.payroll_run_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_item_mutation();

DROP TRIGGER IF EXISTS trg_payslips_lock ON public.payslips;
CREATE TRIGGER trg_payslips_lock
  BEFORE UPDATE OR DELETE ON public.payslips
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_item_mutation();

-- Helper: evaluate progressive slab tax from JSONB rule config
CREATE OR REPLACE FUNCTION public.compute_annual_tds_from_slabs(p_annual_income NUMERIC, p_cfg JSONB)
RETURNS NUMERIC AS $$
DECLARE
  v_std_ded NUMERIC := COALESCE((p_cfg->>'standard_deduction')::numeric, 0);
  v_cess_pct NUMERIC := COALESCE((p_cfg->>'cess_pct')::numeric, 4);
  v_rebate_limit NUMERIC := COALESCE((p_cfg->>'rebate_87a_limit')::numeric, 0);
  v_taxable NUMERIC := GREATEST(0, p_annual_income - v_std_ded);
  v_tax NUMERIC := 0;
  v_slab JSONB;
  v_lo NUMERIC;
  v_hi NUMERIC;
  v_rate NUMERIC;
BEGIN
  IF v_rebate_limit > 0 AND v_taxable <= v_rebate_limit THEN
    RETURN 0;
  END IF;

  FOR v_slab IN SELECT * FROM jsonb_array_elements(COALESCE(p_cfg->'slabs', '[]'::jsonb)) LOOP
    v_lo := (v_slab->>'from')::numeric;
    v_hi := NULLIF(v_slab->>'to', '')::numeric;
    v_rate := (v_slab->>'rate_pct')::numeric;
    IF v_taxable > v_lo THEN
      v_tax := v_tax + (LEAST(v_taxable, COALESCE(v_hi, v_taxable)) - v_lo) * (v_rate / 100.0);
    END IF;
  END LOOP;

  RETURN ROUND(v_tax * (1 + v_cess_pct / 100.0), 2);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Server-side deterministic payroll run calculator (PAY-6.2-01..02, 6.5-01)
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
  v_run_id UUID;
  v_pf_cfg JSONB;
  v_esi_cfg JSONB;
  v_pt_cfg JSONB;
  v_tds_new_cfg JSONB;
  v_tds_old_cfg JSONB;
  v_days_in_period INT;
  v_emp RECORD;
  v_sal RECORD;
  v_regime TEXT;
  v_state TEXT;
  v_lop NUMERIC := 0;
  v_ot_mins INT := 0;
  v_reimb NUMERIC := 0;
  v_basic NUMERIC;
  v_hra NUMERIC;
  v_allow NUMERIC;
  v_gross NUMERIC;
  v_lop_ded NUMERIC;
  v_ot_pay NUMERIC;
  v_epf_emp NUMERIC := 0;
  v_epf_empr NUMERIC := 0;
  v_esi_emp NUMERIC := 0;
  v_esi_empr NUMERIC := 0;
  v_pt NUMERIC := 0;
  v_tds NUMERIC := 0;
  v_net NUMERIC;
  v_bank_last4 CHAR(4);
  v_emp_count INT := 0;
  v_tot_gross NUMERIC := 0;
  v_tot_tax NUMERIC := 0;
  v_tot_net NUMERIC := 0;
  v_slab JSONB;
BEGIN
  IF v_uid IS NOT NULL AND NOT (public.is_hr() OR public.has_permission('payroll.process')) THEN
    RAISE EXCEPTION 'Insufficient privileges to calculate payroll runs.';
  END IF;

  IF p_period_end < p_period_start THEN RAISE EXCEPTION 'Invalid payroll period dates.'; END IF;
  v_days_in_period := (p_period_end - p_period_start + 1);

  -- Load versioned statutory rules effective on p_period_end
  SELECT config INTO v_pf_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'pf' AND active = TRUE AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;
  SELECT config INTO v_esi_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'esi' AND active = TRUE AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;
  SELECT config INTO v_tds_new_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'tds_new' AND active = TRUE AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;
  SELECT config INTO v_tds_old_cfg FROM public.statutory_rule_versions WHERE organisation_id = v_org AND rule_type = 'tds_old' AND active = TRUE AND effective_from <= p_period_end AND (effective_to IS NULL OR effective_to >= p_period_end) ORDER BY effective_from DESC LIMIT 1;

  INSERT INTO public.payroll_runs (organisation_id, legal_entity_id, period, period_start, period_end, pay_date, status)
  VALUES (v_org, p_legal_entity_id, p_period, p_period_start, p_period_end, p_pay_date, 'draft')
  ON CONFLICT (organisation_id, period) DO UPDATE SET
    period_start = EXCLUDED.period_start,
    period_end = EXCLUDED.period_end,
    pay_date = EXCLUDED.pay_date,
    legal_entity_id = EXCLUDED.legal_entity_id
  RETURNING id INTO v_run_id;

  -- Check run is not already locked
  IF EXISTS (SELECT 1 FROM public.payroll_runs WHERE id = v_run_id AND (status = 'disbursed' OR locked_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Payroll run for % is locked/disbursed and cannot be recalculated.', p_period;
  END IF;

  DELETE FROM public.payroll_run_items WHERE payroll_run_id = v_run_id;
  DELETE FROM public.payslips WHERE payroll_run_id = v_run_id;

  FOR v_emp IN
    SELECT e.id AS emp_id, e.profile_id, e.branch_id, b.state AS branch_state
    FROM public.employees e
    LEFT JOIN public.branches b ON b.id = e.branch_id
    WHERE e.organisation_id = v_org
      AND e.lifecycle_status IN ('active', 'probation', 'on_leave', 'notice_period')
      AND (p_legal_entity_id IS NULL OR e.legal_entity_id = p_legal_entity_id)
  LOOP
    SELECT * INTO v_sal
    FROM public.employee_salary_assignments esa
    WHERE esa.employee_id = v_emp.emp_id
      AND esa.effective_from <= p_period_end
      AND (esa.effective_to IS NULL OR esa.effective_to >= p_period_start)
    ORDER BY esa.effective_from DESC LIMIT 1;

    IF NOT FOUND THEN CONTINUE; END IF;

    -- Unpaid leave (LOP) days overlapping period
    SELECT COALESCE(SUM(COALESCE(lr.working_days_count, lr.total_days)), 0) INTO v_lop
    FROM public.leave_requests lr
    WHERE lr.user_id = v_emp.profile_id
      AND lr.organisation_id = v_org
      AND lr.leave_type = 'unpaid'
      AND lr.status = 'approved'
      AND lr.start_date <= p_period_end AND lr.end_date >= p_period_start;

    -- Approved overtime minutes
    SELECT COALESCE(SUM(COALESCE(ot.approved_minutes, ot.requested_minutes)), 0) INTO v_ot_mins
    FROM public.overtime_requests ot
    WHERE ot.user_id = v_emp.profile_id
      AND ot.organisation_id = v_org
      AND ot.status = 'approved'
      AND ot.work_date BETWEEN p_period_start AND p_period_end;

    -- Approved expenses queued for reimbursement
    SELECT COALESCE(SUM(ec.amount), 0) INTO v_reimb
    FROM public.expense_claims ec
    WHERE ec.user_id = v_emp.profile_id
      AND ec.organisation_id = v_org
      AND ec.status = 'approved'
      AND (ec.reimbursement_status IS NULL OR ec.reimbursement_status = 'unpaid');

    SELECT COALESCE(tax_regime, 'new') INTO v_regime FROM public.employee_statutory_ids WHERE employee_id = v_emp.emp_id;
    SELECT account_last4 INTO v_bank_last4 FROM public.employee_bank_accounts WHERE employee_id = v_emp.emp_id AND is_primary = TRUE LIMIT 1;

    v_basic := ROUND(v_sal.monthly_basic, 2);
    v_hra := ROUND(v_sal.monthly_hra, 2);
    v_allow := ROUND(v_sal.monthly_allowances, 2);
    v_ot_pay := ROUND(((v_basic + v_hra + v_allow) / GREATEST(v_days_in_period, 1) / 8.0) * (v_ot_mins / 60.0) * 1.5, 2);
    v_lop_ded := ROUND(((v_basic + v_hra + v_allow) / GREATEST(v_days_in_period, 1)) * LEAST(v_lop, v_days_in_period), 2);
    v_gross := GREATEST(0, v_basic + v_hra + v_allow + v_ot_pay - v_lop_ded);

    -- PF (from effective-dated config)
    v_epf_emp := 0; v_epf_empr := 0;
    IF v_pf_cfg IS NOT NULL THEN
      DECLARE
        v_pf_wage NUMERIC := CASE WHEN (v_pf_cfg->>'wage_ceiling')::numeric > 0 THEN LEAST(v_basic, (v_pf_cfg->>'wage_ceiling')::numeric) ELSE v_basic END;
      BEGIN
        v_epf_emp := ROUND(v_pf_wage * COALESCE((v_pf_cfg->>'employee_pct')::numeric, 12) / 100.0, 2);
        v_epf_empr := ROUND(v_pf_wage * COALESCE((v_pf_cfg->>'employer_pct')::numeric, 12) / 100.0, 2);
      END;
    END IF;

    -- ESI (from effective-dated config)
    v_esi_emp := 0; v_esi_empr := 0;
    IF v_esi_cfg IS NOT NULL AND v_gross <= COALESCE((v_esi_cfg->>'wage_ceiling')::numeric, 21000) THEN
      v_esi_emp := ROUND(v_gross * COALESCE((v_esi_cfg->>'employee_pct')::numeric, 0.75) / 100.0, 2);
      v_esi_empr := ROUND(v_gross * COALESCE((v_esi_cfg->>'employer_pct')::numeric, 3.25) / 100.0, 2);
    END IF;

    -- PT (state-aware from statutory_rule_versions)
    v_pt := 0;
    v_state := COALESCE(v_emp.branch_state, 'KA');
    SELECT config INTO v_pt_cfg FROM public.statutory_rule_versions
    WHERE organisation_id = v_org AND rule_type = 'pt' AND active = TRUE
      AND state IN (v_state, 'ALL') AND effective_from <= p_period_end
      AND (effective_to IS NULL OR effective_to >= p_period_end)
    ORDER BY (state = v_state) DESC, effective_from DESC LIMIT 1;

    IF v_pt_cfg IS NOT NULL THEN
      FOR v_slab IN SELECT * FROM jsonb_array_elements(COALESCE(v_pt_cfg->'slabs', '[]'::jsonb)) LOOP
        IF v_gross >= (v_slab->>'min_gross')::numeric AND (NULLIF(v_slab->>'max_gross', '') IS NULL OR v_gross <= (v_slab->>'max_gross')::numeric) THEN
          v_pt := COALESCE((v_slab->>'monthly_tax')::numeric, 0);
        END IF;
      END LOOP;
    END IF;

    -- TDS (monthly projected annual taxable income)
    v_tds := 0;
    IF v_regime = 'old' AND v_tds_old_cfg IS NOT NULL THEN
      v_tds := ROUND(public.compute_annual_tds_from_slabs(v_gross * 12, v_tds_old_cfg) / 12.0, 2);
    ELSIF v_tds_new_cfg IS NOT NULL THEN
      v_tds := ROUND(public.compute_annual_tds_from_slabs(v_gross * 12, v_tds_new_cfg) / 12.0, 2);
    END IF;

    v_net := GREATEST(0, ROUND(v_gross + v_reimb - (v_epf_emp + v_esi_emp + v_pt + v_tds + v_sal.monthly_fixed_deductions), 2));

    INSERT INTO public.payroll_run_items (
      organisation_id, payroll_run_id, user_id, employee_id, days_in_period, lop_days,
      basic, hra, allowances, overtime_pay, reimbursements, gross_earnings, lop_deduction,
      epf_employee, epf_employer, esi_employee, esi_employer, pt_deduction, tds_deduction,
      other_deductions, net_pay, components_snapshot
    ) VALUES (
      v_org, v_run_id, v_emp.profile_id, v_emp.emp_id, v_days_in_period, v_lop,
      v_basic, v_hra, v_allow, v_ot_pay, v_reimb, v_gross, v_lop_ded,
      v_epf_emp, v_epf_empr, v_esi_emp, v_esi_empr, v_pt, v_tds,
      v_sal.monthly_fixed_deductions, v_net,
      jsonb_build_object('regime', v_regime, 'state', v_state, 'pf_cfg', v_pf_cfg, 'esi_cfg', v_esi_cfg, 'pt_cfg', v_pt_cfg)
    );

    INSERT INTO public.payslips (
      organisation_id, payroll_run_id, user_id, period, pay_date,
      base_salary, bonus, allowances, tax_deduction, benefits_deduction, net_pay, currency, status, bank_last4
    ) VALUES (
      v_org, v_run_id, v_emp.profile_id, p_period, p_pay_date,
      v_basic + v_hra, v_ot_pay + v_reimb, v_allow, v_tds, v_epf_emp + v_esi_emp + v_pt + v_sal.monthly_fixed_deductions,
      v_net, 'INR', 'scheduled', v_bank_last4
    );

    v_emp_count := v_emp_count + 1;
    v_tot_gross := v_tot_gross + v_gross + v_reimb;
    v_tot_tax := v_tot_tax + v_tds;
    v_tot_net := v_tot_net + v_net;
  END LOOP;

  UPDATE public.payroll_runs
  SET employees_count = v_emp_count, gross_total = v_tot_gross, tax_total = v_tot_tax,
      net_total = v_tot_net, status = 'ready_for_approval'
  WHERE id = v_run_id;

  PERFORM public._write_audit_log('PAYROLL_CALCULATED', 'payroll_run', v_run_id::text, jsonb_build_object('period', p_period, 'employees', v_emp_count, 'net_total', v_tot_net));
  RETURN v_run_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Seed default configurable FY 2025-26/2026-27 Indian statutory rule versions for default org
INSERT INTO public.statutory_rule_versions (organisation_id, country, state, rule_type, version_label, effective_from, config) VALUES
  ('00000000-0000-4000-8000-000000000001', 'IN', 'ALL', 'pf', 'EPF-IN-2025', '2025-04-01', '{"employee_pct":12,"employer_pct":12,"wage_ceiling":15000}'::jsonb),
  ('00000000-0000-4000-8000-000000000001', 'IN', 'ALL', 'esi', 'ESI-IN-2025', '2025-04-01', '{"employee_pct":0.75,"employer_pct":3.25,"wage_ceiling":21000}'::jsonb),
  ('00000000-0000-4000-8000-000000000001', 'IN', 'KA', 'pt', 'PT-KA-2025', '2025-04-01', '{"slabs":[{"min_gross":0,"max_gross":24999,"monthly_tax":0},{"min_gross":25000,"max_gross":null,"monthly_tax":200}]}'::jsonb),
  ('00000000-0000-4000-8000-000000000001', 'IN', 'MH', 'pt', 'PT-MH-2025', '2025-04-01', '{"slabs":[{"min_gross":0,"max_gross":7500,"monthly_tax":0},{"min_gross":7501,"max_gross":10000,"monthly_tax":175},{"min_gross":10001,"max_gross":null,"monthly_tax":200}]}'::jsonb),
  ('00000000-0000-4000-8000-000000000001', 'IN', 'ALL', 'tds_new', 'TDS-NEW-FY26', '2025-04-01', '{"standard_deduction":75000,"cess_pct":4,"rebate_87a_limit":1200000,"slabs":[{"from":0,"to":400000,"rate_pct":0},{"from":400000,"to":800000,"rate_pct":5},{"from":800000,"to":1200000,"rate_pct":10},{"from":1200000,"to":1600000,"rate_pct":15},{"from":1600000,"to":2000000,"rate_pct":20},{"from":2000000,"to":2400000,"rate_pct":25},{"from":2400000,"to":null,"rate_pct":30}]}'::jsonb),
  ('00000000-0000-4000-8000-000000000001', 'IN', 'ALL', 'tds_old', 'TDS-OLD-FY26', '2025-04-01', '{"standard_deduction":50000,"cess_pct":4,"rebate_87a_limit":500000,"slabs":[{"from":0,"to":250000,"rate_pct":0},{"from":250000,"to":500000,"rate_pct":5},{"from":500000,"to":1000000,"rate_pct":20},{"from":1000000,"to":null,"rate_pct":30}]}'::jsonb)
ON CONFLICT DO NOTHING;

-- --------------------------------------------------------------------------
-- 2. Documents Vault & Company Policy Acknowledgements (DOC-8.1..8.3)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'employee' CHECK (scope IN ('employee', 'company')),
  requires_expiry BOOLEAN NOT NULL DEFAULT FALSE,
  requires_acknowledgement BOOLEAN NOT NULL DEFAULT FALSE,
  retention_days INT,
  UNIQUE (organisation_id, code)
);

ALTER TABLE public.hr_documents
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.document_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS expiry_date DATE,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'own' CHECK (visibility IN ('own', 'hr', 'org'));

CREATE TABLE IF NOT EXISTS public.company_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.document_categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT,
  file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  version INT NOT NULL DEFAULT 1,
  requires_ack BOOLEAN NOT NULL DEFAULT TRUE,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.document_acknowledgements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  company_doc_id UUID NOT NULL REFERENCES public.company_documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_doc_id, user_id, version)
);

DROP TRIGGER IF EXISTS trg_doc_acks_immutable ON public.document_acknowledgements;
CREATE TRIGGER trg_doc_acks_immutable
  BEFORE UPDATE OR DELETE ON public.document_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();

INSERT INTO public.document_categories (organisation_id, code, name, scope, requires_expiry, requires_acknowledgement) VALUES
  ('00000000-0000-4000-8000-000000000001', 'identity', 'Identity Proof (PAN/Passport/Aadhaar)', 'employee', TRUE, FALSE),
  ('00000000-0000-4000-8000-000000000001', 'contract', 'Offer & Appointment Letters', 'employee', FALSE, TRUE),
  ('00000000-0000-4000-8000-000000000001', 'education', 'Educational Certificates', 'employee', FALSE, FALSE),
  ('00000000-0000-4000-8000-000000000001', 'tax', 'Tax Documents / Form 16', 'employee', FALSE, FALSE),
  ('00000000-0000-4000-8000-000000000001', 'handbook', 'Employee Handbook & Policies', 'company', FALSE, TRUE),
  ('00000000-0000-4000-8000-000000000001', 'circular', 'HR Circulars & Notices', 'company', FALSE, FALSE)
ON CONFLICT (organisation_id, code) DO NOTHING;

-- --------------------------------------------------------------------------
-- 3. Dedicated Expense Categories & Reimbursement Tracking (EXP-9.1-01..05)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  monthly_cap NUMERIC(12,2),
  annual_cap NUMERIC(12,2),
  requires_receipt BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, code)
);

ALTER TABLE public.expense_claims
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.expense_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS receipt_file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expense_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS reimbursement_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (reimbursement_status IN ('unpaid', 'queued_in_payroll', 'paid')),
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS utr_reference TEXT,
  ADD COLUMN IF NOT EXISTS payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL;

INSERT INTO public.expense_categories (organisation_id, code, name, monthly_cap, annual_cap, requires_receipt) VALUES
  ('00000000-0000-4000-8000-000000000001', 'travel', 'Travel & Flight/Rail', 50000, NULL, TRUE),
  ('00000000-0000-4000-8000-000000000001', 'food', 'Food & Accommodation', 15000, NULL, TRUE),
  ('00000000-0000-4000-8000-000000000001', 'conveyance', 'Local Conveyance', 5000, NULL, FALSE),
  ('00000000-0000-4000-8000-000000000001', 'learning', 'Learning & Certifications', NULL, 50000, TRUE),
  ('00000000-0000-4000-8000-000000000001', 'equipment', 'Work Equipment / Broadband', 3000, NULL, TRUE)
ON CONFLICT (organisation_id, code) DO NOTHING;

-- --------------------------------------------------------------------------
-- 4. Report Schedules (RPT-13.6-01)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.report_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('employees', 'attendance', 'leave', 'payroll', 'expenses')),
  format TEXT NOT NULL DEFAULT 'csv' CHECK (format IN ('csv', 'xlsx', 'pdf')),
  cadence TEXT NOT NULL DEFAULT 'monthly' CHECK (cadence IN ('daily', 'weekly', 'monthly')),
  recipients TEXT[] NOT NULL DEFAULT '{}',
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- --------------------------------------------------------------------------
-- 5. RLS & Restrictive Tenant Isolation for All Phase 3 Tables
-- --------------------------------------------------------------------------
DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'salary_components', 'salary_structures', 'employee_salary_assignments',
    'statutory_rule_versions', 'payroll_run_items', 'fnf_settlements',
    'document_categories', 'company_documents', 'document_acknowledgements',
    'expense_categories', 'report_schedules'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(organisation_id)', 'idx_' || v_t || '_org', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY sal_comp_read ON public.salary_components FOR SELECT TO authenticated USING (public.is_hr() OR public.has_permission('payroll.configure'));
CREATE POLICY sal_comp_write ON public.salary_components FOR ALL TO authenticated USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY sal_struct_read ON public.salary_structures FOR SELECT TO authenticated USING (public.is_hr() OR public.has_permission('payroll.configure'));
CREATE POLICY sal_struct_write ON public.salary_structures FOR ALL TO authenticated USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY emp_sal_read ON public.employee_salary_assignments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_salary_assignments.employee_id AND e.profile_id = auth.uid()) OR public.is_hr() OR public.has_permission('payroll.process'));
CREATE POLICY emp_sal_write ON public.employee_salary_assignments FOR ALL TO authenticated
  USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY stat_rules_read ON public.statutory_rule_versions FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY stat_rules_write ON public.statutory_rule_versions FOR ALL TO authenticated USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY payroll_items_read ON public.payroll_run_items FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_hr() OR public.is_ceo_or_admin() OR public.has_permission('payroll.process'));
CREATE POLICY payroll_items_write ON public.payroll_run_items FOR ALL TO authenticated
  USING (public.is_hr() OR public.has_permission('payroll.process')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.process'));

CREATE POLICY fnf_read ON public.fnf_settlements FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = fnf_settlements.employee_id AND e.profile_id = auth.uid()) OR public.is_hr() OR public.has_permission('payroll.process'));
CREATE POLICY fnf_write ON public.fnf_settlements FOR ALL TO authenticated
  USING (public.is_hr() OR public.has_permission('payroll.approve')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.approve'));

CREATE POLICY doc_cats_read ON public.document_categories FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY doc_cats_write ON public.document_categories FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

CREATE POLICY comp_docs_read ON public.company_documents FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY comp_docs_write ON public.company_documents FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

CREATE POLICY doc_acks_read ON public.document_acknowledgements FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_hr());
CREATE POLICY doc_acks_insert ON public.document_acknowledgements FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_active_user());

CREATE POLICY exp_cats_read ON public.expense_categories FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY exp_cats_write ON public.expense_categories FOR ALL TO authenticated USING (public.is_hr() OR public.has_permission('expenses.reimburse')) WITH CHECK (public.is_hr() OR public.has_permission('expenses.reimburse'));

CREATE POLICY rpt_sched_read ON public.report_schedules FOR SELECT TO authenticated USING (public.is_hr() OR public.is_ceo_or_admin() OR public.has_permission('reports.export'));
CREATE POLICY rpt_sched_write ON public.report_schedules FOR ALL TO authenticated USING (public.is_hr() OR public.is_admin_or_super()) WITH CHECK (public.is_hr() OR public.is_admin_or_super());

NOTIFY pgrst, 'reload schema';

COMMIT;
