import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const HR = '11111111-1111-4111-8111-000000000003';
const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const ORG_B = '22222222-2222-4222-8222-000000000001';
const HR_B = '11111111-1111-4111-8111-000000000008';

describe('payroll, expenses, joiners and leavers (062)', () => {
  let db: PGlite;
  let n = 0;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];
  const num = (row: any) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v]));

  /** A person on a salary: basic / HRA / allowances per month. */
  const person = async (basic: number, hra: number, allow: number, opt: { joined?: string; entity?: string; org?: string } = {}) => {
    const uid = id(++n);
    await seedAuthUser(db, { id: uid, email: `p${n}@t.in`, name: `P${n}`, role: 'employee', orgId: opt.org });
    await db.query(`UPDATE public.profiles SET joined_date = $2, legal_entity_id = $3 WHERE id = $1`, [uid, opt.joined ?? '2025-01-01', opt.entity ?? null]);
    await db.query(`INSERT INTO public.employee_salary_assignments (organisation_id, employee_id, annual_ctc, monthly_basic, monthly_hra, monthly_allowances, effective_from)
      SELECT organisation_id, id, $2, $3, $4, $5, '2025-04-01' FROM public.employees WHERE profile_id = $1`, [uid, (basic + hra + allow) * 12, basic, hra, allow]);
    return uid;
  };
  const run = (month: string, last: number, opt: { label?: string; entity?: string; by?: string } = {}) =>
    asUser(db, opt.by ?? HR, async () => (await one(`SELECT public.calculate_payroll_run($1, $2::date, $3::date, $3::date, $4) AS id`,
      [opt.label ?? month, `${month}-01`, `${month}-${last}`, opt.entity ?? null])).id as string);
  const item = async (runId: string, uid: string) => { const r = await one(`SELECT * FROM public.payroll_run_items WHERE payroll_run_id = $1 AND user_id = $2`, [runId, uid]); return r && num(r); };
  const pay = (runId: string) => asUser(db, HR, () => db.query(`UPDATE public.payroll_runs SET status = 'disbursed' WHERE id = $1`, [runId]));

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: HR, email: 'hr@t.in', name: 'HR', role: 'hr' });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('everyone with an account has an employee record', async () => {
    const uid = await person(1, 0, 0);
    expect((await one(`SELECT employee_code FROM public.employees WHERE profile_id = $1`, [uid])).employee_code).toMatch(/^EMP-/);
    await db.query(`DELETE FROM public.employee_salary_assignments`);
  });

  it('unpaid leave counts only working days inside the month', async () => {
    const uid = await person(22000, 0, 0);
    // Mon 29 Jun to Fri 3 Jul 2026: two working days in June, three in July. The browser's own count is ignored.
    const l = await asUser(db, uid, () => one(`INSERT INTO public.leave_requests (user_id, leave_type, reason, start_date, end_date, total_days, working_days_count)
      VALUES ($1, 'unpaid', 'x', '2026-06-29', '2026-07-03', 5, 0.5) RETURNING id, working_days_count`, [uid]));
    expect(Number(l.working_days_count)).toBe(5);
    await asUser(db, HR, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [l.id]));
    expect(await item(await run('2026-06', 30), uid)).toMatchObject({ lop_days: 2, lop_deduction: 2000 }); // 22 working days
    expect((await item(await run('2026-07', 31), uid))!.lop_days).toBe(3);
  });

  it('a whole month of unpaid leave leaves no pay', async () => {
    const uid = await person(30000, 10000, 0);
    const l = await asUser(db, uid, () => one(`INSERT INTO public.leave_requests (user_id, leave_type, reason, start_date, end_date, total_days) VALUES ($1, 'unpaid', 'x', '2026-06-01', '2026-06-30', 30) RETURNING id`, [uid]));
    await asUser(db, HR, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [l.id]));
    expect(await item(await run('2026-06', 30), uid)).toMatchObject({ gross_earnings: 0, epf_employee: 0, net_pay: 0 });
  });

  it('joiners and leavers are paid for the days they worked, then drop off', async () => {
    const joiner = await person(30000, 0, 0, { joined: '2026-06-16' });
    const leaver = await person(30000, 0, 0);
    await asService(db, () => db.query(`INSERT INTO public.hr_offboarding (user_id, last_working_date) VALUES ($1, '2026-06-10')`, [leaver]));
    await asUser(db, HR, () => db.query(`UPDATE public.profiles SET lifecycle_status = 'exited', account_status = 'deactivated' WHERE id = $1`, [leaver]));
    const june = await run('2026-06', 30);
    expect((await item(june, joiner))!.basic).toBe(15000);
    expect((await item(june, leaver))!.basic).toBe(10000);
    expect(await item(await run('2026-05', 31), joiner)).toBeUndefined();
    expect(await item(await run('2026-07', 31), leaver)).toBeUndefined();
  });

  it('someone still onboarding is paid from their joining date', async () => {
    const uid = await person(30000, 0, 0, { joined: '2026-06-01' });
    await db.query(`UPDATE public.profiles SET lifecycle_status = 'onboarding' WHERE id = $1`, [uid]);
    expect((await item(await run('2026-06', 30), uid))!.basic).toBe(30000);
  });

  it('income just over the tax-free limit pays no more tax than the extra income', async () => {
    const uid = await person(107000, 0, 0);
    expect((await item(await run('2026-06', 30), uid))!.tds_deduction).toBe(780); // (12,09,000 - 12,00,000) + 4% cess, over 12 months
  });

  it('PF uses 15,000 before 17 September 2026, both limits in September, and 25,000 after', async () => {
    const uid = await person(40000, 0, 0);
    expect((await item(await run('2026-08', 31), uid))!.epf_employee).toBe(1800);
    expect((await item(await run('2026-09', 30), uid))!.epf_employee).toBe(2360); // 12% of (15,000 x 16/30 + 25,000 x 14/30)
    expect((await item(await run('2026-10', 31), uid))!.epf_employee).toBe(3000);
  });

  it('ESI cover is decided on the normal wage, not on a short month', async () => {
    const uid = await person(30000, 0, 0, { joined: '2026-06-21' });
    expect(await item(await run('2026-06', 30), uid)).toMatchObject({ basic: 10000, esi_employee: 0 });
  });

  it('an expense is paid once, and paying a run settles payslips and expenses then locks everything', async () => {
    const uid = await person(20000, 0, 0);
    const claim = async (amount: number) => {
      const c = await asUser(db, uid, () => one(`INSERT INTO public.expense_claims (user_id, title, category, amount, status, reimbursement_status) VALUES ($1, 'Cab', 'travel', $2, 'approved', 'paid') RETURNING id, status, reimbursement_status`, [uid, amount]));
      expect(c).toMatchObject({ status: 'pending', reimbursement_status: 'unpaid' });
      await asUser(db, HR, () => db.query(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [c.id]));
      return c.id as string;
    };
    const c1 = await claim(500);
    const first = await run('2026-02', 28);
    expect((await item(first, uid))!.reimbursements).toBe(500);
    expect(await run('2026-02', 28)).toBe(first); // recalculating keeps it
    expect((await item(first, uid))!.reimbursements).toBe(500);
    await expect(asUser(db, HR, () => db.query(`UPDATE public.expense_claims SET reimbursement_status = 'paid' WHERE id = $1`, [c1]))).rejects.toThrow(/through payroll/);

    await pay(first);
    expect((await one(`SELECT status FROM public.payslips WHERE payroll_run_id = $1 AND user_id = $2`, [first, uid])).status).toBe('paid');
    expect((await one(`SELECT reimbursement_status FROM public.expense_claims WHERE id = $1`, [c1])).reimbursement_status).toBe('paid');
    expect((await item(await run('2026-03', 31), uid))!.reimbursements).toBe(0);

    await expect(run('2026-02', 28)).rejects.toThrow(/locked/);
    await expect(asUser(db, HR, () => db.query(`INSERT INTO public.payroll_run_items (payroll_run_id, user_id) VALUES ($1, $2)`, [first, HR]))).rejects.toThrow(/locked/);
    await expect(asUser(db, HR, () => db.query(`UPDATE public.payslips SET net_pay = 1 WHERE payroll_run_id = $1`, [first]))).rejects.toThrow(/locked/);
    await expect(asUser(db, HR, () => db.query(`DELETE FROM public.payroll_runs WHERE id = $1`, [first]))).rejects.toThrow(/cannot be deleted/);

    // Paid outside payroll: HR records it once, and nothing else about the claim can change.
    const c2 = await claim(300);
    await expect(asUser(db, HR, () => db.query(`UPDATE public.expense_claims SET amount = 9999 WHERE id = $1`, [c2]))).rejects.toThrow(/cannot be modified/);
    await asUser(db, HR, () => db.query(`UPDATE public.expense_claims SET reimbursement_status = 'paid', utr_reference = 'UTR1' WHERE id = $1`, [c2]));
    await expect(asUser(db, HR, () => db.query(`UPDATE public.expense_claims SET reimbursement_status = 'paid' WHERE id = $1`, [c2]))).rejects.toThrow(/already been paid/);
    expect((await item(await run('2026-04', 30), uid))!.reimbursements).toBe(0);
  });

  it('"Nov 2025" and "November 2025" are one run', async () => {
    await person(10000, 0, 0);
    const a = await run('2025-11', 30, { label: 'Nov 2025' });
    expect(await run('2025-11', 30, { label: 'November 2025' })).toBe(a);
    expect((await one(`SELECT period FROM public.payroll_runs WHERE id = $1`, [a])).period).toBe('November 2025');
  });

  it('two legal entities keep separate runs, and nobody is paid twice', async () => {
    const [x, y] = ['44444444-4444-4444-8444-000000000001', '44444444-4444-4444-8444-000000000002'];
    await db.query(`INSERT INTO public.legal_entities (id, organisation_id, name, legal_name, code) VALUES ($1, '00000000-0000-4000-8000-000000000001', 'X', 'X', 'X'), ($2, '00000000-0000-4000-8000-000000000001', 'Y', 'Y', 'Y')`, [x, y]);
    const px = await person(10000, 0, 0, { entity: x });
    const py = await person(12000, 0, 0, { entity: y });
    const rx = await run('2025-12', 31, { entity: x });
    const ry = await run('2025-12', 31, { entity: y });
    expect(rx).not.toBe(ry);
    expect((await item(rx, px))!.basic).toBe(10000);
    expect((await item(ry, py))!.basic).toBe(12000);
    const rest = await run('2025-12', 31);
    expect(await item(rest, px)).toBeUndefined();
    expect((await one(`SELECT count(*)::int AS n FROM public.payslips WHERE user_id = $1 AND period = 'December 2025'`, [px])).n).toBe(1);
  });

  it('a second company has its own statutory rules and approvals', async () => {
    await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Company B', 'company-b')`, [ORG_B]);
    await seedAuthUser(db, { id: HR_B, email: 'hb@t.in', name: 'HR B', role: 'hr', orgId: ORG_B });
    const uid = await person(20000, 5000, 0, { org: ORG_B });
    const it = await item(await run('2026-10', 31, { by: HR_B }), uid);
    expect(it).toMatchObject({ epf_employee: 2400, pt_deduction: 200, net_pay: 22400 });
    expect((await one(`SELECT count(DISTINCT entity_type)::int AS n FROM public.workflow_definitions WHERE organisation_id = $1`, [ORG_B])).n).toBe(5);
  });

  it('payslip lines add up to the take-home', async () => {
    const bad = await db.query(`SELECT id FROM public.payslips WHERE net_pay > 0 AND abs(base_salary + allowances + bonus - tax_deduction - benefits_deduction - net_pay) > 0.02`);
    expect(bad.rows).toEqual([]);
  });

  it('Payroll Intelligence opens, and a manager without a department sees no one', async () => {
    await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ('00000000-0000-4000-8000-000000000001', 'payroll_expense_intel', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`);
    expect((await one(`SELECT provolatile FROM pg_proc WHERE proname = 'get_payroll_expense_intel_v2'`)).provolatile).toBe('v');
    expect((await asUser(db, HR, () => one(`SELECT public.get_payroll_expense_intel_v2() AS r`))).r.access_scope).toBe('organisation');
    const mgr = id(900);
    await seedAuthUser(db, { id: mgr, email: 'm@t.in', name: 'M', role: 'manager' });
    await expect(asUser(db, mgr, () => db.query(`SELECT public.get_payroll_expense_intel_v2()`))).rejects.toThrow(/not in a department/);
  });
});
