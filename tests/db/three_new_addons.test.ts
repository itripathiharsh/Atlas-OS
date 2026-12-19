import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';

const DEPT_ENG = '77777777-0000-4000-8000-000000000101';
const DEPT_SALES = '77777777-0000-4000-8000-000000000102';
const BR_BLR = '77777777-0000-4000-8000-000000000201';
const BR_MUM = '77777777-0000-4000-8000-000000000202';

const U_A_ADMIN = '77777777-0000-4000-8000-000000000001';
const U_A_HR = '77777777-0000-4000-8000-000000000002';
const U_A_MGR = '77777777-0000-4000-8000-000000000003';
const U_A_EMP = '77777777-0000-4000-8000-000000000004';
const U_A_EMP2 = '77777777-0000-4000-8000-000000000005';
const U_B_ADMIN = '77777777-0000-4000-8000-000000000099';

const ASSET_A = '77777777-0000-4000-8000-000000000301';
const ASSET_B = '77777777-0000-4000-8000-000000000302';

describe('Three Optional Add-ons (Real Postgres 001..044)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(44);
    await asService(db, async () => {
      await db.query(
        `INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B ThreeAddons', 'org-b-three-addons') ON CONFLICT (id) DO NOTHING`,
        [ORG_B]
      );
      await db.query(
        `INSERT INTO public.departments (id, organisation_id, name) VALUES
          ($1::uuid, $3::uuid, 'Engineering'),
          ($2::uuid, $3::uuid, 'Sales')
         ON CONFLICT (id) DO NOTHING`,
        [DEPT_ENG, DEPT_SALES, ORG_A]
      );
      await db.query(
        `INSERT INTO public.branches (id, organisation_id, name, code) VALUES
          ($1::uuid, $3::uuid, 'Bengaluru HQ', 'BLR-T3'),
          ($2::uuid, $3::uuid, 'Mumbai Office', 'MUM-T3')
         ON CONFLICT (id) DO NOTHING`,
        [BR_BLR, BR_MUM, ORG_A]
      );
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@t3-a.test', name: 'Admin A', role: 'admin', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: U_A_HR, email: 'hr@t3-a.test', name: 'HR A', role: 'hr', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: U_A_MGR, email: 'mgr@t3-a.test', name: 'Manager A', role: 'manager', orgId: ORG_A, deptId: DEPT_ENG });
      await seedAuthUser(db, { id: U_A_EMP, email: 'emp1@t3-a.test', name: 'Emp One', role: 'employee', orgId: ORG_A, deptId: DEPT_ENG, managerId: U_A_MGR });
      await seedAuthUser(db, { id: U_A_EMP2, email: 'emp2@t3-a.test', name: 'Emp Two', role: 'employee', orgId: ORG_A, deptId: DEPT_SALES, managerId: U_A_MGR });
      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@t3-b.test', name: 'Admin B', role: 'admin', orgId: ORG_B });

      await db.query(`UPDATE public.profiles SET branch_id = $1::uuid WHERE id IN ($2::uuid, $3::uuid, $4::uuid, $5::uuid)`, [BR_BLR, U_A_ADMIN, U_A_HR, U_A_MGR, U_A_EMP]);
      await db.query(`UPDATE public.profiles SET branch_id = $1::uuid WHERE id = $2::uuid`, [BR_MUM, U_A_EMP2]);

      // Core employees rows
      await db.query(
        `INSERT INTO public.employees (organisation_id, profile_id, employee_code, department_id, branch_id, manager_id, employment_type, joining_date, lifecycle_status)
         VALUES
           ($1::uuid, $2::uuid, 'EMP-T3-001', $5::uuid, $7::uuid, $4::uuid, 'full_time', CURRENT_DATE - 90, 'probation'),
           ($1::uuid, $3::uuid, 'EMP-T3-002', $6::uuid, $8::uuid, $4::uuid, 'contract', CURRENT_DATE - 500, 'exited'),
           ($1::uuid, $4::uuid, 'EMP-T3-003', $5::uuid, $7::uuid, NULL, 'full_time', CURRENT_DATE - 800, 'active')
         ON CONFLICT (profile_id) DO NOTHING`,
        [ORG_A, U_A_EMP, U_A_EMP2, U_A_MGR, DEPT_ENG, DEPT_SALES, BR_BLR, BR_MUM]
      );

      // Org A & Org B IT assets
      await db.query(
        `INSERT INTO public.it_assets (id, organisation_id, tag, name, category, status)
         VALUES
           ($1::uuid, $3::uuid, 'AST-A-001', 'MacBook Pro A', 'laptop', 'in_stock'),
           ($2::uuid, $4::uuid, 'AST-B-001', 'ThinkPad B', 'laptop', 'in_stock')`,
        [ASSET_A, ASSET_B, ORG_A, ORG_B]
      );

      // Seed Core payroll runs & items (Oct & Nov 2026 — >10% MoM swing + LOP + zero basic)
      const rOct = (await db.query(
        `INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status)
         VALUES ($1::uuid, 'October 2026', '2026-10-31', 1, 100000, 10000, 90000, 'disbursed') RETURNING id`,
        [ORG_A]
      )).rows[0].id;
      const rNov = (await db.query(
        `INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status)
         VALUES ($1::uuid, 'November 2026', '2026-11-30', 2, 140000, 12000, 128000, 'draft') RETURNING id`,
        [ORG_A]
      )).rows[0].id;
      await db.query(
        `INSERT INTO public.payroll_run_items (organisation_id, payroll_run_id, user_id, basic, hra, allowances, overtime_pay, lop_days, lop_deduction, gross_earnings, net_pay)
         VALUES
           ($1::uuid, $2::uuid, $4::uuid, 60000, 25000, 15000, 0, 0, 0, 100000, 90000),
           ($1::uuid, $3::uuid, $4::uuid, 60000, 25000, 15000, 20000, 2, 5000, 120000, 108000),
           ($1::uuid, $3::uuid, $5::uuid, 0, 0, 0, 0, 0, 0, 0, 0)`,
        [ORG_A, rOct, rNov, U_A_EMP, U_A_EMP2]
      );

      // Seed Core expense claims: duplicate claim + missing receipt >500 + policy threshold >10000
      await db.query(
        `INSERT INTO public.expense_claims (organisation_id, user_id, title, category, amount, status, receipt_ref, reimbursement_status)
         VALUES
           ($1::uuid, $2::uuid, 'Client Cab', 'travel', 850, 'pending', NULL, 'unpaid'),
           ($1::uuid, $2::uuid, 'client cab', 'travel', 850, 'pending', 'RCPT-1', 'unpaid'),
           ($1::uuid, $2::uuid, 'AWS Cloud Invoice', 'software', 12000, 'approved', 'INV-AWS-9', 'unpaid')`,
        [ORG_A, U_A_EMP]
      );

      // Seed attendance + approved leave containing a SENSITIVE reason string that MUST NOT leak
      await db.query(
        `INSERT INTO public.attendance_logs (organisation_id, user_id, work_date, clock_in, attendance_status)
         VALUES
           ($1::uuid, $2::uuid, CURRENT_DATE - 2, '09:30', 'present'),
           ($1::uuid, $2::uuid, CURRENT_DATE - 1, '00:00', 'absent')
         ON CONFLICT DO NOTHING`,
        [ORG_A, U_A_EMP]
      );
    });
    const lrId = await asUser(db, U_A_EMP, async () =>
      (await db.query(
        `INSERT INTO public.leave_requests (organisation_id, user_id, leave_type, start_date, end_date, total_days, working_days_count, reason, status)
         VALUES ($1::uuid, $2::uuid, 'sick', CURRENT_DATE - 5, CURRENT_DATE - 4, 2, 2, 'CONFIDENTIAL_MEDICAL_DIAGNOSIS_XYZ', 'pending')
         RETURNING id`,
        [ORG_A, U_A_EMP]
      )).rows[0].id
    );
    await asUser(db, U_A_HR, async () => {
      await db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1::uuid`, [lrId]);
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('starts with all 3 add-ons disabled by default and blocks RPC access', async () => {
    const cat = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.get_org_addons_catalog() AS c`)).rows[0].c
    );
    for (const id of ['employee_onboarding', 'payroll_expense_intel', 'people_intelligence']) {
      const row = cat.find((x: any) => x.id === id);
      expect(row).toBeTruthy();
      expect(row.runtime_access).toBe(false);
    }

    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.get_onboarding_dashboard()`))
    ).rejects.toThrow(/not enabled/i);
    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.get_payroll_expense_intel_dashboard()`))
    ).rejects.toThrow(/not enabled/i);
    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.get_people_intelligence_dashboard()`))
    ).rejects.toThrow(/not enabled/i);
  });

  it('Employee Onboarding: lifecycle, doc verification guard, org-scoped assets, probation & data preservation', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('employee_onboarding', TRUE)`);
    });

    // Org B stays disabled
    expect(await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT public.is_addon_enabled('employee_onboarding') AS ok`)).rows[0].ok
    )).toBe(false);

    // Employee blocked from creating journeys
    await expect(
      asUser(db, U_A_EMP, async () =>
        db.query(`SELECT public.create_onboarding_journey($1::uuid, CURRENT_DATE, NULL, 6, 'Hi')`, [U_A_EMP])
      )
    ).rejects.toThrow(/HR or administrators/i);

    // HR creates journey with template
    const tplId = await asService(db, async () =>
      (await db.query(`SELECT id FROM public.onboarding_templates WHERE organisation_id = $1::uuid LIMIT 1`, [ORG_A])).rows[0].id
    );
    const onbId = await asUser(db, U_A_HR, async () =>
      (await db.query(
        `SELECT public.create_onboarding_journey($1::uuid, CURRENT_DATE, $2::uuid, 6, 'Welcome aboard!') AS id`,
        [U_A_EMP, tplId]
      )).rows[0].id
    );
    expect(onbId).toBeTruthy();

    const dash = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.get_onboarding_dashboard() AS d`)).rows[0].d
    );
    expect(dash.kpis.total).toBeGreaterThanOrEqual(1);
    expect(dash.kpis.atlas_flow_enabled).toBe(false); // gracefully degraded after 041

    // Pick a seeded onboarding doc
    const docId = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT id FROM public.onboarding_documents WHERE onboarding_id = $1::uuid LIMIT 1`, [onbId])).rows[0].id
    );

    // Employee CAN submit their own doc
    await asUser(db, U_A_EMP, async () => {
      await db.query(`UPDATE public.onboarding_documents SET status = 'submitted', reference_masked = 'XXXX-1234' WHERE id = $1::uuid`, [docId]);
    });

    // Employee CANNOT self-verify via direct UPDATE (hardened by 043) or via RPC
    await expect(
      asUser(db, U_A_EMP, async () =>
        db.query(`UPDATE public.onboarding_documents SET status = 'verified' WHERE id = $1::uuid`, [docId])
      )
    ).rejects.toThrow();
    await expect(
      asUser(db, U_A_EMP, async () =>
        db.query(`SELECT public.review_onboarding_document($1::uuid, 'verified', 'self')`, [docId])
      )
    ).rejects.toThrow(/HR or administrators/i);

    // HR verifies doc
    await asUser(db, U_A_HR, async () => {
      await db.query(`SELECT public.review_onboarding_document($1::uuid, 'verified', 'Looks valid')`, [docId]);
    });

    // Cross-tenant IT asset hijack blocked by 043
    await expect(
      asUser(db, U_A_HR, async () =>
        db.query(
          `SELECT public.allocate_onboarding_asset($1::uuid, 'laptop', 'Hijack', 'SN-B', $2::uuid, NULL)`,
          [onbId, ASSET_B]
        )
      )
    ).rejects.toThrow(/not found in this organisation/i);

    // Valid Org A asset allocation + employee acknowledgement
    const allocId = await asUser(db, U_A_HR, async () =>
      (await db.query(
        `SELECT public.allocate_onboarding_asset($1::uuid, 'laptop', 'MacBook Pro A', 'SN-A-1', $2::uuid, 'New joiner') AS id`,
        [onbId, ASSET_A]
      )).rows[0].id
    );
    await asUser(db, U_A_EMP, async () => {
      await db.query(`UPDATE public.onboarding_asset_allocations SET status = 'acknowledged' WHERE id = $1::uuid`, [allocId]);
    });

    // Probation review & apply to Core employee status
    await asUser(db, U_A_HR, async () => {
      await db.query(
        `SELECT public.submit_probation_review($1::uuid, 'Strong ramp-up', 'confirm', NULL, TRUE)`,
        [onbId]
      );
    });
    const empRow = await asService(db, async () =>
      (await db.query(`SELECT lifecycle_status, confirmation_date FROM public.employees WHERE profile_id = $1::uuid`, [U_A_EMP])).rows[0]
    );
    expect(empRow.lifecycle_status).toBe('active');
    expect(empRow.confirmation_date).toBeTruthy();

    // Disable preserves data while blocking access
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('employee_onboarding', FALSE)`);
    });
    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.get_onboarding_dashboard()`))
    ).rejects.toThrow(/not enabled/i);
    const preserved = await asService(db, async () =>
      (await db.query(`SELECT count(*)::int AS c FROM public.onboarding_documents WHERE onboarding_id = $1::uuid`, [onbId])).rows[0].c
    );
    expect(preserved).toBe(6);

    // Re-enable restores access cleanly
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('employee_onboarding', TRUE)`);
    });
    const dashAfter = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.get_onboarding_dashboard() AS d`)).rows[0].d
    );
    expect(dashAfter.journeys.length).toBeGreaterThanOrEqual(1);
  });

  it('Payroll & Expense Intel: detects real anomalies, is idempotent, immutable reviews, Core untouched & RBAC', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('payroll_expense_intel', TRUE)`);
    });

    // Regular employee denied
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.run_payroll_expense_anomaly_scan()`))
    ).rejects.toThrow(/Finance, HR, or administrators/i);
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.get_payroll_expense_intel_dashboard()`))
    ).rejects.toThrow(/Restricted/i);

    const beforeRuns = await asService(db, async () =>
      (await db.query(`SELECT period, gross_total, net_total, status FROM public.payroll_runs WHERE organisation_id = $1::uuid ORDER BY pay_date`, [ORG_A])).rows
    );

    const scan1 = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.run_payroll_expense_anomaly_scan() AS s`)).rows[0].s
    );
    const scan2 = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.run_payroll_expense_anomaly_scan() AS s`)).rows[0].s
    );
    expect(scan1.open_anomalies).toBeGreaterThanOrEqual(5);
    expect(scan2.open_anomalies).toBe(scan1.open_anomalies); // idempotent!

    const dash = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.get_payroll_expense_intel_dashboard(6) AS d`)).rows[0].d
    );
    const cats = dash.anomalies.map((a: any) => a.category);
    expect(cats).toContain('duplicate_claim');
    expect(cats).toContain('missing_receipt');
    expect(cats).toContain('policy_threshold');
    expect(cats).toContain('lop_change');
    expect(cats).toContain('missing_component');
    expect(cats).toContain('unusual_overtime');
    expect(cats).toContain('period_variance');
    expect(dash.forecast.is_estimate).toBe(true);

    // Core payroll records MUST remain untouched
    const afterRuns = await asService(db, async () =>
      (await db.query(`SELECT period, gross_total, net_total, status FROM public.payroll_runs WHERE organisation_id = $1::uuid ORDER BY pay_date`, [ORG_A])).rows
    );
    expect(afterRuns).toEqual(beforeRuns);

    // Direct mutation of intel_anomalies blocked
    const anomId = dash.anomalies[0].id;
    await expect(
      asUser(db, U_A_HR, async () =>
        db.query(`UPDATE public.intel_anomalies SET status = 'false_positive' WHERE id = $1::uuid`, [anomId])
      )
    ).rejects.toThrow(/permission denied/i);

    // Audited RPC review works and records review history
    await asUser(db, U_A_HR, async () => {
      await db.query(`SELECT public.review_intel_anomaly($1::uuid, 'reviewed', 'Verified with Finance')`, [anomId]);
    });
    const hist = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT previous_status, new_status, comment FROM public.intel_anomaly_reviews WHERE anomaly_id = $1::uuid`, [anomId])).rows
    );
    expect(hist).toHaveLength(1);
    expect(hist[0].new_status).toBe('reviewed');
  });

  it('People Intelligence: aggregates metrics, filters consistently, hides leave reasons, degrades Pulse gracefully & enforces RBAC', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('people_intelligence', TRUE)`);
    });

    // Regular employee blocked
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.get_people_intelligence_dashboard()`))
    ).rejects.toThrow(/Restricted/i);

    const dash = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.get_people_intelligence_dashboard(NULL, NULL, CURRENT_DATE - 365, CURRENT_DATE) AS d`)).rows[0].d
    );
    expect(dash.overview.total_workforce).toBe(3);
    expect(dash.overview.exits).toBe(1);
    expect(dash.overview.voluntary_exits).toBe(1);
    expect(dash.overview.absenteeism_rate_pct).toBe(50);
    expect(dash.pulse_enabled).toBe(false);
    expect(dash.forecast.is_estimate).toBe(true);

    // ZERO leakage of sensitive individual leave reasons or employee names
    const serialized = JSON.stringify(dash);
    expect(serialized).not.toContain('CONFIDENTIAL_MEDICAL_DIAGNOSIS_XYZ');
    expect(serialized).not.toContain('Emp One');

    // Dept filter applies consistently to employment_types & tenure_distribution (043)
    const filtered = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.get_people_intelligence_dashboard($1::uuid, NULL, CURRENT_DATE - 365, CURRENT_DATE) AS d`, [DEPT_SALES])).rows[0].d
    );
    expect(filtered.overview.total_workforce).toBe(1);
    expect(filtered.employment_types).toEqual([{ type: 'contract', count: 1 }]);
    expect(filtered.tenure_distribution.reduce((s: number, t: any) => s + t.count, 0)).toBe(1);

    // Snapshot persistence works
    await asUser(db, U_A_HR, async () => {
      await db.query(
        `INSERT INTO public.people_intel_snapshots (snapshot_date, headcount, attrition_rate_pct, absenteeism_rate_pct, metrics)
         VALUES (CURRENT_DATE, 2, 33.3, 50.0, '{}'::jsonb)`
      );
    });
    const snaps = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT count(*)::int AS c FROM public.people_intel_snapshots`)).rows[0].c
    );
    expect(snaps).toBe(1);
  });
});
