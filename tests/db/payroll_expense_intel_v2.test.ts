import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';

const ADMIN_A = '10000000-0000-4000-8000-000000000511';
const HR_A = '10000000-0000-4000-8000-000000000512';
const MGR_ENG = '10000000-0000-4000-8000-000000000513';
const EMP_ENG = '10000000-0000-4000-8000-000000000514';
const EMP_SALES = '10000000-0000-4000-8000-000000000515';
const ADMIN_B = '20000000-0000-4000-8000-000000000519';

const DEPT_ENG = 'd0000000-0000-4000-8000-000000000511';
const DEPT_SALES = 'd0000000-0000-4000-8000-000000000512';

describe('Payroll & Expense Intelligence v2 — PostgreSQL, RLS & Safety', () => {
  let db: PGlite;
  let dupAnomalyId: string;
  let octRunId: string;
  let novRunId: string;

  beforeAll(async () => {
    db = await createAtlasTestDb(51);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Beta Intel Org', 'beta-intel-org') ON CONFLICT DO NOTHING`, [ORG_B]);
      await db.query(`INSERT INTO public.departments (id, organisation_id, name) VALUES ($1, $3, 'Eng Intel'), ($2, $3, 'Sales Intel') ON CONFLICT DO NOTHING`, [DEPT_ENG, DEPT_SALES, ORG_A]);

      await seedAuthUser(db, { id: ADMIN_A, email: 'admin51@a.local', name: 'Admin A', role: 'super_admin', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: HR_A, email: 'hr51@a.local', name: 'HR A', role: 'hr', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: MGR_ENG, email: 'mgr51@a.local', name: 'Mgr Eng', role: 'manager', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: EMP_ENG, email: 'emp51e@a.local', name: 'Emp Eng', role: 'employee', orgId: ORG_A, deptId: DEPT_ENG, managerId: MGR_ENG });
      await seedAuthUser(db, { id: EMP_SALES, email: 'emp51s@a.local', name: 'Emp Sales', role: 'employee', orgId: ORG_A, deptId: DEPT_SALES });
      await seedAuthUser(db, { id: ADMIN_B, email: 'admin51@b.local', name: 'Admin B', role: 'super_admin', orgId: ORG_B });

      // Enable add-on only for Org A
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'payroll_expense_intel', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG_A]);

      // Create Core expense policy category with monthly_cap = 4000, requires_receipt = TRUE
      await db.query(`
        INSERT INTO public.expense_categories (organisation_id, code, name, monthly_cap, annual_cap, requires_receipt, active)
        VALUES ($1, 'travel_intel', 'Travel Intel', 4000, 10000, TRUE, TRUE)
        ON CONFLICT DO NOTHING
      `, [ORG_A]);

      // Seed employee records & salary assignments for expected_gross baseline
      const eEng = (await db.query(`INSERT INTO public.employees (organisation_id, profile_id, employee_code, joining_date, department_id) VALUES ($1, $2, 'INT-01', '2025-01-01', $3) RETURNING id`, [ORG_A, EMP_ENG, DEPT_ENG])).rows[0].id;
      const eSales = (await db.query(`INSERT INTO public.employees (organisation_id, profile_id, employee_code, joining_date, department_id) VALUES ($1, $2, 'INT-02', '2025-01-01', $3) RETURNING id`, [ORG_A, EMP_SALES, DEPT_SALES])).rows[0].id;

      await db.query(`
        INSERT INTO public.employee_salary_assignments (organisation_id, employee_id, effective_from, annual_ctc, monthly_basic, monthly_hra, monthly_allowances)
        VALUES ($1, $2, '2026-01-01', 1200000, 50000, 20000, 30000),
               ($1, $3, '2026-01-01', 960000, 40000, 16000, 24000)
      `, [ORG_A, eEng, eSales]);

      // Seed two Core payroll runs: Oct 2026 & Nov 2026
      octRunId = (await db.query(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status) VALUES ($1, 'Oct 2026', '2026-10-31', 2, 180000, 18000, 150000, 'disbursed') RETURNING id`, [ORG_A])).rows[0].id;
      novRunId = (await db.query(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status) VALUES ($1, 'Nov 2026', '2026-11-30', 2, 235000, 24000, 195000, 'ready_for_approval') RETURNING id`, [ORG_A])).rows[0].id;

      // Oct items (normal)
      await db.query(`
        INSERT INTO public.payroll_run_items (organisation_id, payroll_run_id, user_id, employee_id, basic, hra, allowances, gross_earnings, net_pay)
        VALUES ($1, $2, $3, $4, 50000, 20000, 30000, 100000, 85000),
               ($1, $2, $5, $6, 40000, 16000, 24000, 80000, 65000)
      `, [ORG_A, octRunId, EMP_ENG, eEng, EMP_SALES, eSales]);

      // Nov items:
      // - EMP_ENG has salary increase (100k -> 140k), high OT (20k > 25% of 50k basic), 2 LOP days, and high deductions (80k > 50% of 140k)
      // - EMP_SALES has salary drop (80k -> 55k)
      await db.query(`
        INSERT INTO public.payroll_run_items (organisation_id, payroll_run_id, user_id, employee_id, lop_days, lop_deduction, basic, hra, allowances, overtime_pay, gross_earnings, epf_employee, tds_deduction, other_deductions, net_pay)
        VALUES ($1, $2, $3, $4, 2, 3000, 50000, 20000, 50000, 20000, 140000, 6000, 24000, 50000, 57000),
               ($1, $2, $5, $6, 0, 0, 30000, 12000, 13000, 0, 55000, 3600, 2000, 0, 49400)
      `, [ORG_A, novRunId, EMP_ENG, eEng, EMP_SALES, eSales]);

      // Seed expense claims:
      // 1) Duplicate title+amount (EMP_ENG, 2500 x2, triggers policy monthly_cap > 4000 and missing receipt)
      // 2) Near-duplicate same amount within 30d different title (EMP_ENG, 2500)
      // 3) Late submission > 45d (EMP_SALES, 12000 > single_claim_threshold)
      await db.query(`
        INSERT INTO public.expense_claims (organisation_id, user_id, title, category, amount, status, reimbursement_status, expense_date, submitted_at)
        VALUES ($1, $2, 'Airport Cab', 'travel_intel', 2500, 'approved', 'unpaid', CURRENT_DATE - 20, CURRENT_DATE - 20),
               ($1, $2, 'Airport Cab', 'travel_intel', 2500, 'pending', 'unpaid', CURRENT_DATE - 18, CURRENT_DATE - 18),
               ($1, $2, 'City Taxi Return', 'travel_intel', 2500, 'approved', 'paid', CURRENT_DATE - 10, CURRENT_DATE - 10),
               ($1, $3, 'Client Conference', 'travel_intel', 12000, 'pending', 'unpaid', CURRENT_DATE - 60, CURRENT_DATE - 5)
      `, [ORG_A, EMP_ENG, EMP_SALES]);
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('rejects direct client writes to intel_rules_config and allows RPC updates for HR/Admin', async () => {
    await expect(
      asUser(db, ADMIN_A, () => db.query(`UPDATE public.intel_rules_config SET ot_basic_pct = 50 WHERE organisation_id = $1`, [ORG_A]), ORG_A)
    ).rejects.toThrow();

    await expect(
      asUser(db, EMP_ENG, () => db.query(`SELECT public.update_intel_rules_config('{"ot_basic_pct": 15}'::jsonb)`), ORG_A)
    ).rejects.toThrow(/Only HR or administrators/);

    const updated = await asUser(db, HR_A, () =>
      db.query(`SELECT (public.update_intel_rules_config('{"ot_basic_pct": 20, "deduction_gross_pct": 45}'::jsonb)).ot_basic_pct AS ot`),
      ORG_A
    );
    expect(Number(updated.rows[0].ot)).toBe(20);
  });

  it('detects payroll, expense, policy cap, near-duplicate, late, deduction & dept spike anomalies idempotently with anti-duplicate alerts', async () => {
    const first = (await asUser(db, ADMIN_A, () => db.query(`SELECT public.run_payroll_expense_anomaly_scan() AS r`), ORG_A)).rows[0].r;
    expect(first.open_anomalies).toBeGreaterThanOrEqual(8);
    expect(first.alerts_sent).toBeGreaterThan(0);

    // Second scan must NOT send duplicate notifications for the same unresolved anomalies
    const second = (await asUser(db, ADMIN_A, () => db.query(`SELECT public.run_payroll_expense_anomaly_scan() AS r`), ORG_A)).rows[0].r;
    expect(second.alerts_sent).toBe(0);

    const cats = new Set(
      (await asUser(db, HR_A, () => db.query(`SELECT category FROM public.intel_anomalies`), ORG_A)).rows.map((r: any) => r.category)
    );
    for (const expected of [
      'duplicate_claim',
      'possible_duplicate',
      'missing_receipt',
      'policy_threshold',
      'policy_cap_exceeded',
      'late_submission',
      'salary_increase',
      'salary_drop',
      'unusual_overtime',
      'unusual_deduction',
      'period_variance',
      'department_payroll_spike',
    ]) {
      expect(cats.has(expected)).toBe(true);
    }

    // Core payroll_runs totals must remain untouched
    const nov = (await asService(db, () => db.query(`SELECT gross_total, status FROM public.payroll_runs WHERE id = $1`, [novRunId]))).rows[0];
    expect(Number(nov.gross_total)).toBe(235000);
    expect(nov.status).toBe('ready_for_approval');

    dupAnomalyId = (await asUser(db, HR_A, () => db.query(`SELECT id FROM public.intel_anomalies WHERE category = 'duplicate_claim' LIMIT 1`), ORG_A)).rows[0].id;
  });

  it('compares payroll periods accurately for HR and denies managers/employees', async () => {
    const cmp = (await asUser(db, HR_A, () => db.query(`SELECT public.compare_payroll_periods('Oct 2026', 'Nov 2026') AS c`), ORG_A)).rows[0].c;
    expect(Number(cmp.deltas.gross_diff)).toBe(55000);
    expect(cmp.employee_deltas.length).toBe(2);
    expect(cmp.department_deltas.length).toBe(2);

    await expect(
      asUser(db, MGR_ENG, () => db.query(`SELECT public.compare_payroll_periods('Oct 2026', 'Nov 2026')`), ORG_A)
    ).rejects.toThrow(/Restricted/);
  });

  it('scopes department managers strictly to own-dept expense aggregates with zero salary anomalies', async () => {
    const mgrDash = (await asUser(db, MGR_ENG, () => db.query(`SELECT public.get_payroll_expense_intel_v2(6, NULL, NULL) AS d`), ORG_A)).rows[0].d;
    expect(mgrDash.access_scope).toBe('department');
    expect(mgrDash.runs).toEqual([]);
    expect(mgrDash.forecast_snapshots).toEqual([]);
    // Managers never receive payroll anomalies or employee names
    for (const a of mgrDash.anomalies) {
      expect(a.domain).toBe('expense');
      expect(a.employee_name).toBeNull();
      expect(a.department_name).toBe('Eng Intel');
    }
    // Truthful payment status: paid claim without paid_at/utr MUST NOT count as paid_amount
    expect(Number(mgrDash.expenses.paid_amount)).toBe(0);

    // Employee is strictly blocked
    await expect(
      asUser(db, EMP_ENG, () => db.query(`SELECT public.get_payroll_expense_intel_v2(6, NULL, NULL)`), ORG_A)
    ).rejects.toThrow(/Restricted/);
  });

  it('enforces full review lifecycle v2 with assigned manager scoping & immutable history', async () => {
    // HR assigns Eng expense duplicate anomaly to MGR_ENG
    await asUser(db, HR_A, () =>
      db.query(`SELECT public.review_intel_anomaly_v2($1, 'reviewed', 'Investigating receipt', $2, 'Requested cab bill')`, [dupAnomalyId, MGR_ENG]),
      ORG_A
    );
    // Assigned manager can update their own-dept expense anomaly
    await asUser(db, MGR_ENG, () =>
      db.query(`SELECT public.review_intel_anomaly_v2($1, 'confirmed_issue', 'Confirmed double submission', NULL, 'Hold payout')`, [dupAnomalyId]),
      ORG_A
    );
    // Manager cannot review payroll salary anomaly
    const payAnomId = (await asUser(db, HR_A, () => db.query(`SELECT id FROM public.intel_anomalies WHERE domain = 'payroll' LIMIT 1`), ORG_A)).rows[0].id;
    await expect(
      asUser(db, MGR_ENG, () => db.query(`SELECT public.review_intel_anomaly_v2($1, 'closed', 'Trying bypass')`, [payAnomId]), ORG_A)
    ).rejects.toThrow(/Only Finance, HR/);

    // HR closes anomaly and verifies history length = 3
    await asUser(db, HR_A, () => db.query(`SELECT public.review_intel_anomaly_v2($1, 'closed', 'Resolved in Core')`, [dupAnomalyId]), ORG_A);
    const hist = await asUser(db, HR_A, () => db.query(`SELECT previous_status, new_status FROM public.intel_anomaly_reviews WHERE anomaly_id = $1 ORDER BY created_at ASC`, [dupAnomalyId]), ORG_A);
    expect(hist.rows.length).toBe(3);
    expect(hist.rows[2].new_status).toBe('closed');
  });

  it('isolates Org B and blocks access when the add-on is disabled', async () => {
    await expect(
      asUser(db, ADMIN_B, () => db.query(`SELECT public.get_payroll_expense_intel_v2(6, NULL, NULL)`), ORG_B)
    ).rejects.toThrow(/not enabled/);

    // Save forecast snapshot for Org A and confirm Org B gets 0 rows via RLS
    await asUser(db, ADMIN_A, () =>
      db.query(`SELECT public.save_intel_forecast_snapshot('2026-12', 207500, 5000, 'Low', 'Mean')`),
      ORG_A
    );
    const bRows = await asUser(db, ADMIN_B, () => db.query(`SELECT * FROM public.intel_forecast_snapshots`), ORG_B);
    expect(bRows.rows.length).toBe(0);
  });
});
