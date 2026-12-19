-- ==============================================================================
-- 043_addon_security_and_filter_hardening.sql
-- Hardens migration 042 add-on policies and filter consistency:
--   1. Prevents employees from self-verifying onboarding_documents (can only submit)
--   2. Prevents employees from creating/deleting onboarding_asset_allocations (can only acknowledge)
--   3. Enforces organisation_id scoping on it_assets update inside allocate_onboarding_asset()
--   4. Applies p_dept_id / p_branch_id filters consistently to manager ratio,
--      employment_types, and tenure_distribution in get_people_intelligence_dashboard()
--   5. Adds trigger-independent server-side check blocking employee self-promotion
--      of onboarding document status
-- ==============================================================================

BEGIN;

-- 1. Tighten onboarding_documents RLS: HR/Admin full write; employees can only UPDATE to 'submitted'
DROP POLICY IF EXISTS onb_docs_write ON public.onboarding_documents;
DROP POLICY IF EXISTS onb_docs_hr_write ON public.onboarding_documents;
DROP POLICY IF EXISTS onb_docs_emp_submit ON public.onboarding_documents;

CREATE POLICY onb_docs_hr_write ON public.onboarding_documents FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY onb_docs_emp_submit ON public.onboarding_documents FOR UPDATE TO authenticated
  USING (
    public.is_addon_enabled('employee_onboarding')
    AND user_id = auth.uid()
    AND status IN ('pending', 'resubmission_requested', 'submitted')
  )
  WITH CHECK (
    public.is_addon_enabled('employee_onboarding')
    AND user_id = auth.uid()
    AND status = 'submitted'
  );

-- 2. Tighten onboarding_asset_allocations RLS: HR/Admin full write; employees can only acknowledge
DROP POLICY IF EXISTS onb_assets_write ON public.onboarding_asset_allocations;
DROP POLICY IF EXISTS onb_assets_hr_write ON public.onboarding_asset_allocations;
DROP POLICY IF EXISTS onb_assets_emp_ack ON public.onboarding_asset_allocations;

CREATE POLICY onb_assets_hr_write ON public.onboarding_asset_allocations FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY onb_assets_emp_ack ON public.onboarding_asset_allocations FOR UPDATE TO authenticated
  USING (
    public.is_addon_enabled('employee_onboarding')
    AND user_id = auth.uid()
    AND status = 'allocated'
  )
  WITH CHECK (
    public.is_addon_enabled('employee_onboarding')
    AND user_id = auth.uid()
    AND status = 'acknowledged'
  );

-- 3. Scope it_assets update inside allocate_onboarding_asset() strictly to current org
CREATE OR REPLACE FUNCTION public.allocate_onboarding_asset(
  p_onboarding_id UUID,
  p_asset_category TEXT,
  p_asset_label TEXT,
  p_serial TEXT DEFAULT NULL,
  p_it_asset_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
  v_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or IT administrators can allocate onboarding assets.';
  END IF;

  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;

  IF p_it_asset_id IS NOT NULL THEN
    UPDATE public.it_assets
    SET assigned_to = v_onb.user_id, status = 'assigned'
    WHERE id = p_it_asset_id AND organisation_id = v_org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Referenced IT asset not found in this organisation.';
    END IF;
  END IF;

  INSERT INTO public.onboarding_asset_allocations (
    organisation_id, onboarding_id, user_id, it_asset_id, asset_category, asset_label, serial_number, status, allocated_by, notes
  ) VALUES (
    v_org, p_onboarding_id, v_onb.user_id, p_it_asset_id, p_asset_category, p_asset_label, p_serial, 'allocated', auth.uid(), p_notes
  ) RETURNING id INTO v_id;

  PERFORM public._write_audit_log('ONBOARDING_ASSET_ALLOCATED', 'onboarding_asset', v_id::TEXT, jsonb_build_object('label', p_asset_label, 'category', p_asset_category));
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. Apply department & branch filters consistently across People Intelligence sections
CREATE OR REPLACE FUNCTION public.get_people_intelligence_dashboard(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_from_date DATE DEFAULT (CURRENT_DATE - 180),
  p_to_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_total INT := 0;
  v_active INT := 0;
  v_joiners INT := 0;
  v_exits INT := 0;
  v_vol_exits INT := 0;
  v_invol_exits INT := 0;
  v_att_total INT := 0;
  v_att_absent INT := 0;
  v_attrition NUMERIC := 0;
  v_absent_rate NUMERIC := 0;
  v_mgr_ratio NUMERIC := 0;
  v_insights JSONB := '[]'::jsonb;
  v_pulse_on BOOLEAN := public.is_addon_enabled('pulse', v_org);
  v_depts JSONB;
  v_branches JSONB;
  v_emp_types JSONB;
  v_tenure JSONB;
  v_leave_util JSONB;
BEGIN
  IF NOT public.is_addon_enabled('people_intelligence', v_org) THEN
    RAISE EXCEPTION 'People Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Restricted: HR, CEO, or Admin access required for People Intelligence.';
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE lifecycle_status IN ('active', 'joined', 'onboarding', 'probation', 'on_leave', 'notice_period'))::int,
    count(*) FILTER (WHERE joining_date BETWEEN p_from_date AND p_to_date)::int,
    count(*) FILTER (WHERE lifecycle_status IN ('exited', 'retired', 'terminated'))::int,
    count(*) FILTER (WHERE lifecycle_status = 'exited')::int,
    count(*) FILTER (WHERE lifecycle_status IN ('terminated'))::int
  INTO v_total, v_active, v_joiners, v_exits, v_vol_exits, v_invol_exits
  FROM public.employees e
  WHERE e.organisation_id = v_org
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_attrition := CASE WHEN v_total = 0 THEN 0 ELSE ROUND((v_exits::numeric / GREATEST(1, v_total)::numeric) * 100, 1) END;

  SELECT count(*)::int, count(*) FILTER (WHERE attendance_status IN ('absent', 'on_leave'))::int
  INTO v_att_total, v_att_absent
  FROM public.attendance_logs a
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.organisation_id = v_org
    AND a.work_date BETWEEN p_from_date AND p_to_date
    AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR p.branch_id = p_branch_id);

  v_absent_rate := CASE WHEN v_att_total = 0 THEN 0 ELSE ROUND((v_att_absent::numeric / v_att_total::numeric) * 100, 1) END;

  SELECT CASE WHEN count(DISTINCT manager_id) = 0 THEN v_active ELSE ROUND(v_active::numeric / GREATEST(1, count(DISTINCT manager_id))::numeric, 1) END
  INTO v_mgr_ratio
  FROM public.employees e
  WHERE e.organisation_id = v_org
    AND e.manager_id IS NOT NULL
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_depts
  FROM (
    SELECT COALESCE(dep.name, 'Unassigned') AS department,
           count(*)::int AS headcount,
           count(*) FILTER (WHERE e.lifecycle_status IN ('exited', 'terminated', 'retired'))::int AS exits
    FROM public.employees e
    LEFT JOIN public.departments dep ON dep.id = e.department_id
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY dep.name ORDER BY headcount DESC
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb) INTO v_branches
  FROM (
    SELECT COALESCE(br.name, 'Unassigned') AS branch, count(*)::int AS headcount
    FROM public.employees e
    LEFT JOIN public.branches br ON br.id = e.branch_id
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY br.name ORDER BY headcount DESC
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('type', employment_type, 'count', cnt)), '[]'::jsonb) INTO v_emp_types
  FROM (
    SELECT e.employment_type, count(*)::int AS cnt
    FROM public.employees e
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY e.employment_type
  ) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', bucket, 'count', cnt)), '[]'::jsonb) INTO v_tenure
  FROM (
    SELECT CASE
      WHEN e.joining_date IS NULL THEN 'Unspecified'
      WHEN CURRENT_DATE - e.joining_date < 180 THEN '< 6 months'
      WHEN CURRENT_DATE - e.joining_date < 365 THEN '6–12 months'
      WHEN CURRENT_DATE - e.joining_date < 1095 THEN '1–3 years'
      ELSE '3+ years'
    END AS bucket, count(*)::int AS cnt
    FROM public.employees e
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY bucket
  ) tb;

  -- Aggregate leave utilisation WITHOUT exposing individual leave reasons or employee names
  SELECT COALESCE(jsonb_agg(jsonb_build_object('leave_type', leave_type, 'days', days, 'requests', reqs)), '[]'::jsonb) INTO v_leave_util
  FROM (
    SELECT lr.leave_type, COALESCE(sum(lr.working_days_count), 0) AS days, count(*)::int AS reqs
    FROM public.leave_requests lr
    JOIN public.profiles p ON p.id = lr.user_id
    WHERE lr.organisation_id = v_org AND lr.status = 'approved'
      AND lr.start_date BETWEEN p_from_date AND p_to_date
      AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
    GROUP BY lr.leave_type
  ) lu;

  -- Strictly data-grounded insights (never fabricated)
  IF v_exits > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'attrition', 'message', v_exits || ' recorded exit(s) (' || v_attrition || '% turnover across ' || v_total || ' employees).'));
  ELSE
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'retention', 'message', 'Zero employee exits recorded in the selected dataset (' || v_active || ' active employees).'));
  END IF;
  IF v_absent_rate >= 10 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'absenteeism', 'message', 'Aggregate absenteeism rate is ' || v_absent_rate || '% across ' || v_att_total || ' attendance logs.'));
  END IF;
  IF v_joiners > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'growth', 'message', v_joiners || ' employee(s) joined during ' || p_from_date || ' to ' || p_to_date || '.'));
  END IF;
  IF NOT v_pulse_on THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'integration', 'message', 'Pulse add-on is disabled — engagement survey correlations are paused until Pulse is enabled.'));
  END IF;

  RETURN jsonb_build_object(
    'overview', jsonb_build_object(
      'total_workforce', v_total,
      'active_employees', v_active,
      'new_joiners', v_joiners,
      'exits', v_exits,
      'voluntary_exits', v_vol_exits,
      'involuntary_exits', v_invol_exits,
      'attrition_rate_pct', v_attrition,
      'absenteeism_rate_pct', v_absent_rate,
      'attendance_logs_analyzed', v_att_total,
      'manager_to_employee_ratio', v_mgr_ratio
    ),
    'by_department', v_depts,
    'by_branch', v_branches,
    'employment_types', v_emp_types,
    'tenure_distribution', v_tenure,
    'leave_utilisation', v_leave_util,
    'pulse_enabled', v_pulse_on,
    'privacy_note', 'All absenteeism and leave utilisation metrics are aggregated. Individual sensitive leave reasons are never displayed here.',
    'forecast', jsonb_build_object(
      'is_estimate', TRUE,
      'projected_headcount_6m', v_active + GREATEST(0, ROUND((v_joiners - v_exits) * 0.5)::int),
      'estimated_exits_6m', ROUND(v_active * (v_attrition / 100.0) * 0.5, 1),
      'assumptions', 'Linear extrapolation of net hiring minus recorded exit rate over the selected window; treats aggregate trends only, never predicts individuals.',
      'confidence', CASE WHEN v_total < 20 THEN 'Low (small workforce sample size)' ELSE 'Moderate (historical trend extrapolation)' END
    ),
    'insights', v_insights
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

NOTIFY pgrst, 'reload schema';

COMMIT;
