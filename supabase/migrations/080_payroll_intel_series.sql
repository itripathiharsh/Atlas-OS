-- 080: month-by-month numbers behind the Payroll Intel charts.
--
-- get_payroll_expense_intel_v2 adds departments and salary parts up over every payroll ever run, so the page could not
-- draw them over time, and the month and department filters did not change them. This returns small monthly totals
-- (never one person's name or pay) that the page can add up any way it likes. Who may see what stays the same:
-- finance, HR, the CEO and admins see the company; a manager sees only expense claims from their own department.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_payroll_intel_series()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_full BOOLEAN := public.is_finance() OR public.is_hr() OR public.is_ceo_or_admin();
  v_dept UUID;
  v_from DATE;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (v_full OR public.is_manager_or_above()) THEN
    RAISE EXCEPTION 'Restricted: Manager, Finance, HR, CEO, or Admin role required.';
  END IF;
  SELECT department_id INTO v_dept FROM public.profiles WHERE id = auth.uid();
  IF NOT v_full AND v_dept IS NULL THEN
    RAISE EXCEPTION 'You are not in a department yet, so there is nothing to show. Ask HR to set your department.';
  END IF;
  v_from := date_trunc('month', CURRENT_DATE)::date - INTERVAL '23 months';

  RETURN jsonb_build_object(
    'payroll', CASE WHEN NOT v_full THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.ym, x.department) FROM (
        SELECT to_char(r.pay_date, 'YYYY-MM') AS ym,
               p.department_id, COALESCE(dep.name, 'No department') AS department,
               p.branch_id, COALESCE(br.name, 'No branch') AS branch,
               bool_and(r.status = 'disbursed') AS paid,
               count(DISTINCT i.user_id)::int AS people,
               sum(i.gross_earnings) AS gross, sum(i.net_pay) AS net,
               sum(i.basic) AS basic, sum(i.hra) AS hra, sum(i.allowances) AS allowances,
               sum(i.bonus) AS bonus, sum(i.arrears) AS arrears, sum(i.overtime_pay) AS overtime,
               sum(i.reimbursements) AS reimbursed, sum(i.lop_deduction) AS unpaid_leave,
               sum(i.tds_deduction) AS tds, sum(i.epf_employee) AS epf, sum(i.esi_employee) AS esi,
               sum(i.pt_deduction) AS pt, sum(i.other_deductions) AS other,
               sum(i.epf_employer + i.esi_employer) AS employer
        FROM public.payroll_run_items i
        JOIN public.payroll_runs r ON r.id = i.payroll_run_id
        JOIN public.profiles p ON p.id = i.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        LEFT JOIN public.branches br ON br.id = p.branch_id
        WHERE i.organisation_id = v_org AND r.organisation_id = v_org AND r.pay_date >= v_from
        GROUP BY 1, 2, 3, 4, 5
      ) x
    ), '[]'::jsonb) END,
    'expenses', COALESCE((
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.ym, x.department, x.category) FROM (
        SELECT to_char(COALESCE(c.expense_date, c.submitted_at), 'YYYY-MM') AS ym,
               p.department_id, COALESCE(dep.name, 'No department') AS department,
               p.branch_id, COALESCE(br.name, 'No branch') AS branch,
               c.category,
               CASE WHEN c.status = 'rejected' THEN 'rejected'
                    WHEN c.reimbursement_status = 'paid' THEN 'paid'
                    WHEN c.status = 'approved' THEN 'approved'
                    ELSE 'waiting' END AS stage,
               count(*)::int AS claims, sum(c.amount) AS amount
        FROM public.expense_claims c
        JOIN public.profiles p ON p.id = c.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        LEFT JOIN public.branches br ON br.id = p.branch_id
        WHERE c.organisation_id = v_org
          AND COALESCE(c.expense_date, c.submitted_at) >= v_from
          AND (v_full OR p.department_id = v_dept)
        GROUP BY 1, 2, 3, 4, 5, 6, 7
      ) x
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.get_payroll_intel_series() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_payroll_intel_series() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
