import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `80808080-8080-4080-8080-${String(n).padStart(12, '0')}`;
const U = { hr: id(1), ceo: id(2), mgr: id(3), fin: id(4), emp: id(5), sales: id(6), lone: id(7) };
const ROLE = { hr: 'hr', ceo: 'ceo', mgr: 'manager', fin: 'employee', emp: 'employee', sales: 'employee', lone: 'manager' };
const ENG = id(20);
const SALES = id(21);

describe('payroll intel month by month (080)', () => {
  let db: PGlite;
  const read = (who: keyof typeof U) => asUser(db, U[who], async () => (await db.query<any>(`SELECT public.get_payroll_intel_series() AS r`)).rows[0].r);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [k, uid] of Object.entries(U)) await seedAuthUser(db, { id: uid, email: `${k}@t.in`, name: k, role: ROLE[k as keyof typeof U] });
    await asService(db, async () => {
      await db.query(`INSERT INTO public.departments (id, organisation_id, name) VALUES ($1, $3, 'Eng Test'), ($2, $3, 'Sales Test')`, [ENG, SALES, ORG]);
      await db.query(`UPDATE public.profiles SET department_id = $1 WHERE id = ANY($2::uuid[])`, [ENG, [U.mgr, U.emp]]);
      await db.query(`UPDATE public.profiles SET department_id = $1 WHERE id = $2`, [SALES, U.sales]);
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'payroll_expense_intel', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
      await db.query(`INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id) SELECT $1, $2, id FROM public.roles WHERE organisation_id = $1 AND code = 'finance_admin'`, [ORG, U.fin]);
      const run = (await db.query<any>(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, status) VALUES ($1, 'This month', CURRENT_DATE, 'draft') RETURNING id`, [ORG])).rows[0].id;
      const old = (await db.query<any>(`INSERT INTO public.payroll_runs (organisation_id, period, pay_date, status) VALUES ($1, 'Long ago', CURRENT_DATE - INTERVAL '3 years', 'draft') RETURNING id`, [ORG])).rows[0].id;
      for (const [r, who, gross] of [[run, U.emp, 1000], [run, U.mgr, 2000], [run, U.sales, 700], [old, U.emp, 9999]] as const) {
        await db.query(`INSERT INTO public.payroll_run_items (organisation_id, payroll_run_id, user_id, basic, gross_earnings, net_pay, tds_deduction) VALUES ($1, $2, $3, $4::numeric, $4::numeric, $4::numeric - 100, 100)`, [ORG, r, who, gross]);
      }
    });
    for (const [who, amount] of [['emp', 50], ['sales', 80]] as const) await asUser(db, U[who], () => db.query(`INSERT INTO public.expense_claims (user_id, title, category, amount) VALUES ($1, 'Cab', 'Travel', $2)`, [U[who], amount]));
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('gives finance, HR and the CEO each department’s totals, without names', async () => {
    for (const who of ['fin', 'hr', 'ceo'] as const) {
      const r = await read(who);
      expect(r.payroll.map((x: any) => [x.department, x.people, Number(x.gross), Number(x.net), x.paid])).toEqual([['Eng Test', 2, 3000, 2800, false], ['Sales Test', 1, 700, 600, false]]);
      expect(r.expenses.map((x: any) => [x.department, x.stage, x.claims, Number(x.amount)])).toEqual([['Eng Test', 'waiting', 1, 50], ['Sales Test', 'waiting', 1, 80]]);
      expect(JSON.stringify(r)).not.toContain(U.emp);
    }
  });

  it('gives a manager only their department’s claims and no pay', async () => {
    const r = await read('mgr');
    expect(r.payroll).toEqual([]);
    expect(r.expenses.map((x: any) => x.department)).toEqual(['Eng Test']);
  });

  it('refuses employees, and managers without a department', async () => {
    await expect(read('emp')).rejects.toThrow(/Restricted/);
    await expect(read('lone')).rejects.toThrow(/not in a department/);
  });
});
