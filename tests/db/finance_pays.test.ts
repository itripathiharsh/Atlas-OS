import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `79797979-7979-4979-8979-${String(n).padStart(12, '0')}`;
const U = { admin: id(1), hr: id(2), ceo: id(3), mgr: id(4), fin: id(5), emp: id(6), mate: id(7), otherMgr: id(8) };
const ROLE = { admin: 'admin', hr: 'hr', ceo: 'ceo', mgr: 'manager', fin: 'employee', emp: 'employee', mate: 'employee', otherMgr: 'manager' };

describe('finance pays people (079)', () => {
  let db: PGlite;
  const rows = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows;
  const one = async (sql: string, p: unknown[] = []) => (await rows(sql, p))[0];
  const as = <T>(who: keyof typeof U, fn: () => Promise<T>) => asUser(db, U[who], fn);
  const calculate = (who: keyof typeof U, month: string, last: number) =>
    as(who, async () => (await one(`SELECT public.calculate_payroll_run($1, $2::date, $3::date, $3::date, NULL) AS id`, [month, `${month}-01`, `${month}-${last}`])).id as string);
  const markRunPaid = (who: keyof typeof U, run: string) => as(who, () => rows(`UPDATE public.payroll_runs SET status = 'disbursed' WHERE id = $1 RETURNING id`, [run]));
  const setSalary = (who: keyof typeof U, forWhom: keyof typeof U, basic = 30000) => as(who, () => rows(
    `INSERT INTO public.employee_salary_assignments (employee_id, annual_ctc, monthly_basic, monthly_hra, monthly_allowances, effective_from) SELECT id, $2, $3, 0, 0, '2026-01-01' FROM public.employees WHERE profile_id = $1 RETURNING id`, [U[forWhom], basic * 12, basic]));
  const claim = async (who: keyof typeof U, title: string, file: string | null = null) => (await as(who, () => one(
    `INSERT INTO public.expense_claims (user_id, title, category, amount, receipt_file_id) VALUES ($1, $2, 'Travel', 500, $3) RETURNING id`, [U[who], title, file]))).id as string;
  const wf = async (c: string) => (await one(`SELECT workflow_instance_id AS w FROM public.expense_claims WHERE id = $1`, [c])).w as string;
  const decide = (who: keyof typeof U, w: string) => as(who, async () => (await one(`SELECT public.decide_workflow_step($1, 'approved', NULL) AS r`, [w])).r);
  const markClaimPaid = (who: keyof typeof U, c: string) => as(who, () => rows(`UPDATE public.expense_claims SET reimbursement_status = 'paid', utr_reference = 'UTR9' WHERE id = $1 RETURNING id`, [c]));
  const finance = (on: boolean) => asService(db, () => on
    ? db.query(`INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id) SELECT $1, $2, id FROM public.roles WHERE organisation_id = $1 AND code = 'finance_admin'`, [ORG, U.fin])
    : db.query(`DELETE FROM public.user_role_assignments WHERE user_id = $1 AND role_id IN (SELECT id FROM public.roles WHERE code = 'finance_admin')`, [U.fin]));

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [k, uid] of Object.entries(U)) await seedAuthUser(db, { id: uid, email: `${k}@t.in`, name: k, role: ROLE[k as keyof typeof U] });
    await asService(db, async () => {
      await db.query(`UPDATE public.profiles SET manager_id = $1 WHERE id = ANY($2::uuid[])`, [U.mgr, [U.emp, U.mate, U.fin]]);
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'payroll_expense_intel', TRUE), ($1, 'integration_hub', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
    });
    await finance(true);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('tells each person whether they pay, and who does', async () => {
    const r = async (who: keyof typeof U) => (await as(who, () => one(`SELECT public.pay_rights() AS r`))).r;
    expect(await r('fin')).toEqual({ is_finance: true, can_pay: true, finance: [{ id: U.fin, name: 'fin' }] });
    for (const who of ['admin', 'hr', 'ceo', 'mgr', 'emp'] as const) expect(await r(who)).toMatchObject({ is_finance: false, can_pay: false, finance: [{ name: 'fin' }] });
  });

  it('finance sets salaries, but not their own; HR sees them and sets only the finance person’s', async () => {
    for (const who of ['emp', 'mate', 'mgr'] as const) expect(await setSalary('fin', who)).toHaveLength(1);
    await expect(setSalary('fin', 'fin', 900000)).rejects.toThrow(/row-level security/);
    await expect(setSalary('hr', 'emp')).rejects.toThrow(/row-level security/);
    await expect(setSalary('mgr', 'emp')).rejects.toThrow(/row-level security/);
    expect(await setSalary('hr', 'fin')).toHaveLength(1);
    const seen = (who: keyof typeof U) => as(who, async () => (await rows(`SELECT id FROM public.employee_salary_assignments`)).length);
    expect([await seen('fin'), await seen('hr'), await seen('emp'), await seen('mgr')]).toEqual([4, 4, 1, 1]);
  });

  it('finance runs payroll and pays it; HR and the admin only look', async () => {
    for (const who of ['hr', 'admin', 'ceo', 'mgr', 'emp'] as const) await expect(calculate(who, '2026-09', 30)).rejects.toThrow(/Finance does this/);
    const run = await calculate('fin', '2026-09', 30);
    const seen = (who: keyof typeof U, table: string) => as(who, async () => (await rows(`SELECT id FROM public.${table}`)).length);
    for (const who of ['fin', 'hr', 'admin'] as const) for (const [t, n] of [['payroll_runs', 1], ['payslips', 4], ['payroll_run_items', 4]] as const) expect([who, t, await seen(who, t)]).toEqual([who, t, n]);
    for (const who of ['emp', 'mate', 'mgr'] as const) for (const [t, n] of [['payroll_runs', 0], ['payslips', 1], ['payroll_run_items', 1]] as const) expect([who, t, await seen(who, t)]).toEqual([who, t, n]);
    for (const who of ['hr', 'admin', 'ceo', 'mgr', 'emp'] as const) expect(await markRunPaid(who, run)).toEqual([]);
    expect(await as('hr', () => rows(`UPDATE public.payslips SET net_pay = 1 RETURNING id`))).toEqual([]);
    expect(await markRunPaid('fin', run)).toHaveLength(1);
    expect(await one(`SELECT status, approved_by_id FROM public.payroll_runs WHERE id = $1`, [run])).toEqual({ status: 'disbursed', approved_by_id: U.fin });
  });

  it('a claim goes manager, then finance, and only finance pays it', async () => {
    const c = await claim('emp', 'Cab');
    await expect(as('hr', () => rows(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [c]))).rejects.toThrow(/not authorized/);
    expect(await decide('mgr', await wf(c))).toBe('pending');
    await expect(as('hr', () => rows(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [c]))).rejects.toThrow(/Finance has to approve/);
    expect(await decide('fin', await wf(c))).toBe('approved');
    for (const who of ['hr', 'admin', 'mgr'] as const) await expect(markClaimPaid(who, c)).rejects.toThrow(/Only finance/);
    expect(await markClaimPaid('ceo', c)).toEqual([]);
    await expect(markClaimPaid('emp', c)).resolves.toEqual([]);
    expect(await markClaimPaid('fin', c)).toHaveLength(1);
  });

  it('the finance person’s own claim is approved and paid by someone else', async () => {
    const c = await claim('fin', 'Bank visit');
    expect(await decide('mgr', await wf(c))).toBe('pending');
    await expect(decide('fin', await wf(c))).rejects.toThrow(/Self-approval/);
    await decide('admin', await wf(c));
    await expect(markClaimPaid('fin', c)).rejects.toThrow(/your own/);
    expect(await markClaimPaid('hr', c)).toHaveLength(1);
  });

  it('the bill opens for the people deciding the claim and nobody else', async () => {
    const file = (await as('emp', () => one(`INSERT INTO public.files (name, storage_path, file_type, size_bytes, folder, permissions, owner_id) VALUES ('bill.png', $1, 'image/png', 10, 'Receipts', 'Confidential', $2) RETURNING id`, [`${ORG}/${U.emp}/bill.png`, U.emp]))).id;
    await asService(db, () => db.exec('ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT ON storage.objects TO authenticated;'));
    await asService(db, () => db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('atlas-files', $1)`, [`${ORG}/${U.emp}/bill.png`]));
    const opens = async () => {
      const out: string[] = [];
      for (const who of Object.keys(U) as (keyof typeof U)[]) {
        const [f, s] = await as(who, async () => [(await rows(`SELECT id FROM public.files WHERE id = $1`, [file])).length, (await rows(`SELECT name FROM storage.objects WHERE name LIKE '%bill.png'`)).length]);
        expect([who, f]).toEqual([who, s]);
        if (f) out.push(who);
      }
      return out;
    };
    expect(await opens()).toEqual(['admin', 'emp']);
    await claim('emp', 'Hotel', file);
    expect(await opens()).toEqual(['admin', 'hr', 'mgr', 'fin', 'emp']);
    // Putting someone else's file on your claim opens it for no one.
    const secret = (await as('emp', () => one(`INSERT INTO public.files (name, storage_path, file_type, size_bytes, folder, permissions, owner_id) VALUES ('pay.pdf', $1, 'application/pdf', 10, 'General', 'Confidential', $2) RETURNING id`, [`${ORG}/${U.emp}/pay.pdf`, U.emp]))).id;
    await claim('mate', 'Trick', secret).catch(() => undefined);
    for (const who of ['mate', 'mgr', 'fin', 'hr'] as const) expect(await as(who, () => rows(`SELECT id FROM public.files WHERE id = $1`, [secret]))).toEqual([]);
  });

  it('an approver sees every step of the request, others see none', async () => {
    const w = await wf(await claim('emp', 'Lunch'));
    const steps = (who: keyof typeof U) => as(who, async () => (await rows(`SELECT id FROM public.workflow_step_actions WHERE instance_id = $1`, [w])).length);
    expect([await steps('mgr'), await steps('fin'), await steps('emp'), await steps('mate'), await steps('otherMgr')]).toEqual([2, 2, 2, 0, 0]);
  });

  it('finance opens Payroll Intelligence and the Tally file; staff do not', async () => {
    expect((await as('fin', () => one(`SELECT public.get_payroll_expense_intel_v2() AS r`))).r.access_scope).toBe('organisation');
    expect((await as('fin', () => one(`SELECT public.generate_tally_payroll_export(NULL) AS r`))).r.xml).toContain('<ENVELOPE>');
    await as('fin', () => one(`SELECT public.run_payroll_expense_anomaly_scan() AS r`));
    await expect(as('emp', () => rows(`SELECT public.generate_tally_payroll_export(NULL)`))).rejects.toThrow(/Only Finance/);
    await expect(as('emp', () => rows(`SELECT public.get_payroll_expense_intel_v2()`))).rejects.toThrow();
  });

  it('with nobody in finance, HR pays, and claims stop going to the person who left', async () => {
    await asService(db, () => db.query(`UPDATE public.profiles SET account_status = 'deactivated' WHERE id = $1`, [U.fin]));
    expect((await as('hr', () => one(`SELECT public.pay_rights() AS r`))).r).toEqual({ is_finance: false, can_pay: true, finance: [] });
    const c = await claim('emp', 'Train');
    const step2 = await one(`SELECT assigned_approver_id AS a FROM public.workflow_step_actions WHERE instance_id = $1 AND step_order = 2`, [await wf(c)]);
    expect(step2.a).toBe(U.admin);
    await decide('mgr', await wf(c));
    await decide('admin', await wf(c));
    expect(await markClaimPaid('hr', c)).toHaveLength(1);
    const run = await calculate('hr', '2026-10', 31);
    expect(await markRunPaid('hr', run)).toHaveLength(1);
    await asService(db, () => db.query(`UPDATE public.profiles SET account_status = 'active' WHERE id = $1`, [U.fin]));
    await expect(calculate('hr', '2026-11', 30)).rejects.toThrow(/Finance does this/);
  });
});
