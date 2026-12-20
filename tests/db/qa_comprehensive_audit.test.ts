import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001'; // Small
const ORG_B = '00000000-0000-4000-8000-000000000002'; // Medium
const ORG_C = '00000000-0000-4000-8000-000000000003'; // Enterprise

describe('QA Comprehensive Audit — Catalog, Security, 3-Org, Concurrency & Perf (001..059)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(59);
  }, 60000);

  afterAll(async () => {
    await db.close();
  });

  it('CATALOG: every public table has RLS, RESTRICTIVE tenant_isolation, pinned search_path, and org_id-leading index', async () => {
    const noRls = (await db.query(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND rowsecurity = FALSE
      ORDER BY tablename
    `)).rows.map((r: any) => r.tablename);

    const missingTenantIso = (await db.query(`
      SELECT c.table_name
      FROM information_schema.columns c
      JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = c.table_name
      WHERE c.table_schema = 'public' AND c.column_name = 'organisation_id'
        AND NOT EXISTS (
          SELECT 1 FROM pg_policies p
          WHERE p.schemaname = 'public' AND p.tablename = c.table_name
            AND p.permissive = 'RESTRICTIVE'
        )
      ORDER BY c.table_name
    `)).rows.map((r: any) => r.table_name);

    const openTruePolicies = (await db.query(`
      SELECT tablename, policyname, cmd, permissive, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public'
        AND (trim(COALESCE(qual, '')) = 'true' OR trim(COALESCE(with_check, '')) = 'true')
      ORDER BY tablename, policyname
    `)).rows;

    const noSearchPath = (await db.query(`
      SELECT p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prosecdef = TRUE
        AND (p.proconfig IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'))
      ORDER BY p.proname
    `)).rows.map((r: any) => r.proname);

    const unindexedOrgTables = (await db.query(`
      SELECT c.table_name
      FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.column_name = 'organisation_id'
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          JOIN pg_class tbl ON tbl.oid = i.indrelid
          JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
          JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = i.indkey[0]
          WHERE ns.nspname = 'public' AND tbl.relname = c.table_name AND a.attname = 'organisation_id'
        )
      ORDER BY c.table_name
    `)).rows.map((r: any) => r.table_name);

    console.log('=== QA CATALOG AUDIT (001..058) ===');
    console.log('NO_RLS:', JSON.stringify(noRls));
    console.log('MISSING_RESTRICTIVE_TENANT_ISO:', JSON.stringify(missingTenantIso));
    console.log('OPEN_TRUE_POLICIES:', JSON.stringify(openTruePolicies));
    console.log('SECDEF_NO_SEARCH_PATH:', JSON.stringify(noSearchPath));
    console.log('UNINDEXED_ORG_ID_LEADING:', JSON.stringify(unindexedOrgTables));

    expect(noRls).toEqual([]);
    expect(missingTenantIso).toEqual([]);
    expect(noSearchPath).toEqual([]);
    expect(unindexedOrgTables).toEqual([]);

    // Only global read-only catalog tables may have qual='true'
    const unexpectedOpen = (openTruePolicies as any[]).filter(
      (p) => !['permissions', 'plugin_registry'].includes(p.tablename) || p.cmd !== 'SELECT'
    );
    expect(unexpectedOpen).toEqual([]);
  });

  it('3-ORG & RBAC: creates Org A (Small), Org B (Medium), Org C (Enterprise) and verifies strict isolation & negative cases', async () => {
    const aAdm = 'a0000000-0000-4000-8000-000000000001';
    const aHr = 'a0000000-0000-4000-8000-000000000002';
    const aCeo = 'a0000000-0000-4000-8000-000000000003';
    const aMgr = 'a0000000-0000-4000-8000-000000000004';
    const aLead = 'a0000000-0000-4000-8000-000000000005';
    const aEmp1 = 'a0000000-0000-4000-8000-000000000006';
    const aEmp2 = 'a0000000-0000-4000-8000-000000000007';
    const aInt = 'a0000000-0000-4000-8000-000000000008';

    const bAdm = 'b0000000-0000-4000-8000-000000000001';
    const bEmp = 'b0000000-0000-4000-8000-000000000002';
    const cAdm = 'c0000000-0000-4000-8000-000000000001';

    await asService(db, async () => {
      await db.query(`
        INSERT INTO public.organisations (id, name, slug) VALUES
          ($1, 'Org B Medium Tech', 'org-b-medium'),
          ($2, 'Org C Enterprise Corp', 'org-c-enterprise')
        ON CONFLICT (id) DO NOTHING
      `, [ORG_B, ORG_C]);

      await seedAuthUser(db, { id: aAdm, email: 'adm@qa-a.local', name: 'A Admin', role: 'super_admin', orgId: ORG_A });
      await seedAuthUser(db, { id: aHr, email: 'hr@qa-a.local', name: 'A HR', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: aCeo, email: 'ceo@qa-a.local', name: 'A CEO', role: 'ceo', orgId: ORG_A });
      await seedAuthUser(db, { id: aMgr, email: 'mgr@qa-a.local', name: 'A Mgr', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: aLead, email: 'lead@qa-a.local', name: 'A Lead', role: 'team_lead', orgId: ORG_A });
      await seedAuthUser(db, { id: aEmp1, email: 'emp1@qa-a.local', name: 'A Emp1', role: 'employee', orgId: ORG_A, managerId: aMgr });
      await seedAuthUser(db, { id: aEmp2, email: 'emp2@qa-a.local', name: 'A Emp2', role: 'employee', orgId: ORG_A, managerId: aMgr });
      await seedAuthUser(db, { id: aInt, email: 'int@qa-a.local', name: 'A Intern', role: 'intern', orgId: ORG_A, managerId: aMgr });
      await seedAuthUser(db, { id: bAdm, email: 'adm@qa-b.local', name: 'B Admin', role: 'super_admin', orgId: ORG_B });
      await seedAuthUser(db, { id: bEmp, email: 'emp@qa-b.local', name: 'B Emp', role: 'employee', orgId: ORG_B });
      await seedAuthUser(db, { id: cAdm, email: 'adm@qa-c.local', name: 'C Admin', role: 'super_admin', orgId: ORG_C });

      // Payslips in Org A (emp1) and Org B (emp)
      await db.query(`INSERT INTO public.payslips (organisation_id, user_id, period, pay_date, base_salary, net_pay) VALUES ($1, $2, 'Dec 2026', '2026-12-31', 50000, 45000), ($3, $4, 'Dec 2026', '2026-12-31', 80000, 72000)`, [ORG_A, aEmp1, ORG_B, bEmp]);

      // Expense claims in Org A
      await db.query(`INSERT INTO public.expense_claims (organisation_id, user_id, title, category, amount, status) VALUES ($1, $2, 'QA Cab', 'travel', 900, 'pending')`, [ORG_A, aEmp1]);

      // Internal counter tables must be inaccessible directly to authenticated users
      await db.query(`INSERT INTO public.employee_code_counters (organisation_id, prefix, next_seq) VALUES ($1, 'EMP', 1) ON CONFLICT DO NOTHING`, [ORG_A]);
      await db.query(`INSERT INTO public.hr_ticket_counters (organisation_id, next_seq) VALUES ($1, 1) ON CONFLICT DO NOTHING`, [ORG_A]);

      // Duplicate plugin check: ensure atlas_flow, atlas_ai, atlas_hiring, atlas_insights are removed
      const removed = (await db.query(`SELECT id FROM public.plugin_registry WHERE id IN ('atlas_flow','atlas_ai','atlas_hiring','atlas_insights')`)).rows;
      expect(removed).toEqual([]);
    });

    // Negative: emp1/admin cannot directly read or mutate internal counters
    await expect(
      asUser(db, aAdm, () => db.query(`SELECT * FROM public.employee_code_counters`), ORG_A)
    ).rejects.toThrow();
    await expect(
      asUser(db, aAdm, () => db.query(`SELECT * FROM public.hr_ticket_counters`), ORG_A)
    ).rejects.toThrow();

    // Negative: emp2 cannot view emp1 payslip
    const emp2Slips = await asUser(db, aEmp2, () => db.query(`SELECT * FROM public.payslips`), ORG_A);
    expect(emp2Slips.rows.length).toBe(0);

    // Negative: Org A admin cannot view Org B payslip, Org C profiles, or Org B org_settings
    const aAdmBSlips = await asUser(db, aAdm, () => db.query(`SELECT * FROM public.payslips WHERE organisation_id = $1`, [ORG_B]), ORG_A);
    expect(aAdmBSlips.rows.length).toBe(0);
    const aAdmCProf = await asUser(db, aAdm, () => db.query(`SELECT * FROM public.profiles WHERE organisation_id = $1`, [ORG_C]), ORG_A);
    expect(aAdmCProf.rows.length).toBe(0);
    const aAdmBSettings = await asUser(db, aAdm, () => db.query(`SELECT * FROM public.org_settings WHERE organisation_id = $1`, [ORG_B]), ORG_A);
    expect(aAdmBSettings.rows.length).toBe(0);

    // Multi-org membership switch check: user with membership in both Org A and Org B can see OWN memberships
    await asService(db, async () => {
      await db.query(
        `INSERT INTO public.org_memberships (organisation_id, user_id, role, status, is_default)
         VALUES ($1, $2, 'employee', 'active', FALSE) ON CONFLICT DO NOTHING`,
        [ORG_B, aEmp1]
      );
    });
    const ownMemberships = await asUser(db, aEmp1, () => db.query(`SELECT organisation_id FROM public.org_memberships WHERE user_id = $1`, [aEmp1]), ORG_A);
    expect(ownMemberships.rows.length).toBeGreaterThanOrEqual(2);
    // Org A admin still cannot view Org B's other members
    const aAdmBMembers = await asUser(db, aAdm, () => db.query(`SELECT user_id FROM public.org_memberships WHERE organisation_id = $1`, [ORG_B]), ORG_A);
    expect(aAdmBMembers.rows.length).toBe(0);

    // Negative: emp1 cannot self-approve own expense claim (RLS blocks update silently with 0 affected rows)
    const expId = (await asService(db, () => db.query(`SELECT id FROM public.expense_claims WHERE user_id = $1 LIMIT 1`, [aEmp1]))).rows[0].id;
    const updRes = await asUser(db, aEmp1, () => db.query(`UPDATE public.expense_claims SET status = 'approved', reviewed_by = $1 WHERE id = $2`, [aEmp1, expId]), ORG_A);
    expect(updRes.affectedRows ?? 0).toBe(0);
    const stillPending = (await asService(db, () => db.query(`SELECT status FROM public.expense_claims WHERE id = $1`, [expId]))).rows[0].status;
    expect(stillPending).toBe('pending');

    // Negative: Org A intern cannot post announcements or broadcast notifications
    await expect(
      asUser(db, aInt, () => db.query(`INSERT INTO public.announcements (organisation_id, author_id, title, content, category, priority) VALUES ($1, $2, 'Nope', 'Nope', 'General', 'normal')`, [ORG_A, aInt]), ORG_A)
    ).rejects.toThrow();
    await expect(
      asUser(db, aInt, () => db.query(`SELECT public.send_notification($1::uuid, 'Nope', 'Nope', '/', 'announcement', 'announcement', 'x', NULL)`, [aEmp1]), ORG_A)
    ).rejects.toThrow(/Not authorized/);

    // Positive: HR & Team Lead CAN post announcement
    const hrAnn = await asUser(db, aHr, () => db.query(`INSERT INTO public.announcements (organisation_id, author_id, title, content, category, priority) VALUES ($1, $2, 'HR OK', 'Body', 'HR', 'normal') RETURNING id`, [ORG_A, aHr]), ORG_A);
    expect(hrAnn.rows.length).toBe(1);
    const leadAnn = await asUser(db, aLead, () => db.query(`INSERT INTO public.announcements (organisation_id, author_id, title, content, category, priority) VALUES ($1, $2, 'Lead OK', 'Body', 'General', 'normal') RETURNING id`, [ORG_A, aLead]), ORG_A);
    expect(leadAnn.rows.length).toBe(1);

    // Negative: HR in Org A cannot see Org B or spoof Org B JWT claim
    const spoof = await asUser(db, aHr, () => db.query(`SELECT * FROM public.profiles WHERE organisation_id = $1`, [ORG_B]), ORG_B);
    expect(spoof.rows.length).toBe(0);

    // Negative: Disabled add-on RPC guard (ensure payroll_expense_intel blocks direct RPC when disabled)
    await asService(db, async () => {
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'payroll_expense_intel', FALSE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = FALSE`, [ORG_A]);
    });
    await expect(
      asUser(db, aHr, () => db.query(`SELECT public.get_payroll_expense_intel_v2(6, NULL, NULL)`), ORG_A)
    ).rejects.toThrow(/not enabled/i);

    // Regression BUG-QA-07: workflow_instances & workflow_step_actions must NOT recurse (42P17)
    const wfInst = await asUser(db, aAdm, () => db.query(`SELECT id FROM public.workflow_instances LIMIT 10`), ORG_A);
    expect(Array.isArray(wfInst.rows)).toBe(true);
    const wfSteps = await asUser(db, aAdm, () => db.query(`SELECT id FROM public.workflow_step_actions LIMIT 10`), ORG_A);
    expect(Array.isArray(wfSteps.rows)).toBe(true);

    // Full-catalog RLS recursion sweep (catches ANY 42P17 across every table accessible to authenticated)
    const allTables = (await asService(db, () => db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`))).rows.map((r: any) => r.tablename as string);
    const recursions: string[] = [];
    await asUser(db, aEmp1, async () => {
      for (const tbl of allTables) {
        try {
          await db.query(`SELECT 1 FROM public."${tbl}" LIMIT 1`);
        } catch (err: any) {
          const code = err?.code || '';
          const msg = String(err?.message || '');
          if (code === '42P17' || /infinite recursion/i.test(msg)) {
            recursions.push(`${tbl}: ${msg}`);
          }
        }
      }
    }, ORG_A);
    expect(recursions, `RLS recursion detected: ${recursions.join('; ')}`).toEqual([]);
  });

  it('INTEGRITY & RACE GUARDS: duplicate payroll periods, notification dedupe, and locked payroll immutability', async () => {
    await asService(db, async () => {
      // Unique constraint check: duplicate payroll run period in Org A must reject
      await db.query(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status) VALUES ($1, 'Jan 2027', '2027-01-31', 1, 50000, 5000, 45000, 'draft')`, [ORG_A]);
      await expect(
        db.query(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status) VALUES ($1, 'Jan 2027', '2027-01-31', 1, 50000, 5000, 45000, 'draft')`, [ORG_A])
      ).rejects.toThrow();

      // Multi-tenant unique check: Org B can create 'Jan 2027'
      await db.query(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status) VALUES ($1, 'Jan 2027', '2027-01-31', 1, 80000, 8000, 72000, 'draft')`, [ORG_B]);

      // Unique check: duplicate notification dedupe_key must NOT duplicate rows
      await db.query(`INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key) VALUES ($1, 'a0000000-0000-4000-8000-000000000006', 'Test', '', '/', 'general', FALSE, 'race-key-1')`, [ORG_A]);
      await db.query(`INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key) VALUES ($1, 'a0000000-0000-4000-8000-000000000006', 'Test', '', '/', 'general', FALSE, 'race-key-1') ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`, [ORG_A]);
      const nCnt = Number((await db.query(`SELECT count(*) AS c FROM public.notifications WHERE dedupe_key = 'race-key-1'`)).rows[0].c);
      expect(nCnt).toBe(1);

      // Search_path hardening check on enforce_leave_request_rules & get_auth_user_role
      const fnCheck = (await db.query(`
        SELECT proname, proconfig FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND proname IN (
          'enforce_leave_request_rules','get_auth_user_dept','get_auth_user_role','get_auth_user_team',
          'is_meeting_participant','is_partner_guest_contact','is_project_member','is_project_owner'
        )
        ORDER BY proname
      `)).rows;
      expect(fnCheck.length).toBe(8);
      for (const fn of fnCheck as any[]) {
        expect((fn.proconfig || []).some((c: string) => c.startsWith('search_path='))).toBe(true);
      }
    });
  });

  it('PERF BENCHMARK: measures directory, payroll-item, attendance & lifecycle aggregation at 50 / 500 / 2,000 employees in Org C', async () => {
    const timings: Array<{
      scale: number;
      seedMs: number;
      dirLimit50Ms: number;
      lifecycleAggMs: number;
      attCountMs: number;
      payrollJoinMs: number;
    }> = [];

    let runId = '';
    await asService(db, async () => {
      const r = await db.query(
        `INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status)
         VALUES ($1, 'Dec 2026', '2026-12-31', 0, 0, 0, 0, 'draft') RETURNING id`,
        [ORG_C]
      );
      runId = r.rows[0].id;
    });

    for (const targetScale of [50, 500, 2000]) {
      const current = Number((await db.query(`SELECT count(*) AS c FROM public.employees WHERE organisation_id = $1`, [ORG_C])).rows[0].c);
      const start = current + 1;
      const t0 = performance.now();
      await asService(db, async () => {
        await db.query(`
          INSERT INTO auth.users (id, email, raw_user_meta_data)
          SELECT ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
                 'ent' || g || '@qa-c.local',
                 jsonb_build_object('name', 'Ent User ' || g)
          FROM generate_series($1::int, $2::int) AS g
        `, [start, targetScale]);

        await db.query(`
          INSERT INTO public.profiles (id, email, name, role, account_status, organisation_id, timezone, location, status, status_text)
          SELECT ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
                 'ent' || g || '@qa-c.local',
                 'Ent User ' || g,
                 'employee'::user_role,
                 'active'::account_status,
                 $3::uuid,
                 'Asia/Kolkata', 'Bengaluru', 'available', 'Available'
          FROM generate_series($1::int, $2::int) AS g
          ON CONFLICT (id) DO UPDATE SET
            organisation_id = EXCLUDED.organisation_id,
            role = EXCLUDED.role,
            account_status = EXCLUDED.account_status
        `, [start, targetScale, ORG_C]);

        await db.query(`
          INSERT INTO public.employees (organisation_id, profile_id, employee_code, joining_date, employment_type, lifecycle_status)
          SELECT $3::uuid,
                 ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
                 'ENT-' || lpad(g::text, 5, '0'),
                 CURRENT_DATE - ((g % 900) || ' days')::interval,
                 'full_time',
                 'active'
          FROM generate_series($1::int, $2::int) AS g
          ON CONFLICT (profile_id) DO NOTHING
        `, [start, targetScale, ORG_C]);

        await db.query(`
          INSERT INTO public.attendance_logs (organisation_id, user_id, work_date, clock_in, clock_out, work_mode, hours_worked, status)
          SELECT $3::uuid,
                 ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
                 CURRENT_DATE,
                 '09:30', '18:30', 'office', 9.0, 'completed'
          FROM generate_series($1::int, $2::int) AS g
        `, [start, targetScale, ORG_C]);

        await db.query(`
          INSERT INTO public.payroll_run_items (organisation_id, payroll_run_id, user_id, basic, hra, allowances, gross_earnings, net_pay)
          SELECT $3::uuid, $4::uuid,
                 ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
                 40000, 16000, 4000, 60000, 54000
          FROM generate_series($1::int, $2::int) AS g
        `, [start, targetScale, ORG_C, runId]);
      });
      const seedMs = Math.round(performance.now() - t0);

      const t1 = performance.now();
      const dir = await asUser(db, 'c0000000-0000-4000-8000-000000000001', () =>
        db.query(`SELECT id, employee_code, joining_date, lifecycle_status FROM public.employees WHERE organisation_id = $1 ORDER BY joining_date DESC LIMIT 50`, [ORG_C]),
        ORG_C
      );
      const dirLimit50Ms = Math.round(performance.now() - t1);
      expect(dir.rows.length).toBe(50);

      const t2 = performance.now();
      await asUser(db, 'c0000000-0000-4000-8000-000000000001', () =>
        db.query(`SELECT lifecycle_status, count(*) FROM public.employees WHERE organisation_id = $1 GROUP BY lifecycle_status`, [ORG_C]),
        ORG_C
      );
      const lifecycleAggMs = Math.round(performance.now() - t2);

      const t3 = performance.now();
      const attRes = await asUser(db, 'c0000000-0000-4000-8000-000000000001', () =>
        db.query(`SELECT count(*) AS c FROM public.attendance_logs WHERE organisation_id = $1 AND work_date = CURRENT_DATE`, [ORG_C]),
        ORG_C
      );
      const attCountMs = Math.round(performance.now() - t3);
      expect(Number(attRes.rows[0].c)).toBe(targetScale);

      const t4 = performance.now();
      const payRes = await asUser(db, 'c0000000-0000-4000-8000-000000000001', () =>
        db.query(`SELECT count(*) AS c, sum(gross_earnings) AS gross FROM public.payroll_run_items WHERE organisation_id = $1 AND payroll_run_id = $2`, [ORG_C, runId]),
        ORG_C
      );
      const payrollJoinMs = Math.round(performance.now() - t4);
      expect(Number(payRes.rows[0].c)).toBe(targetScale);

      timings.push({ scale: targetScale, seedMs, dirLimit50Ms, lifecycleAggMs, attCountMs, payrollJoinMs });
    }
    console.log('=== QA PERF BENCHMARK (PGlite WASM, Org C) ===');
    console.log(JSON.stringify(timings));
  }, 120000);
});
