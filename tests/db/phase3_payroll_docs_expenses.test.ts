import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const U_HR = '33333333-0000-4000-8000-000000000001';
const U_EMP_HIGH = '33333333-0000-4000-8000-000000000002';
const U_EMP_ESI = '33333333-0000-4000-8000-000000000003';

describe('Phase 3 — Payroll Engine, Statutory Precision, Lock Guards & Policy Acks (Real Postgres)', () => {
  let db: PGlite;
  let empHighId: string;
  let empEsiId: string;

  beforeAll(async () => {
    db = await createAtlasTestDb(35);
    await asService(db, async () => {
      await seedAuthUser(db, { id: U_HR, email: 'hr@p3.test', name: 'HR', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_EMP_HIGH, email: 'high@p3.test', name: 'High Earner', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_EMP_ESI, email: 'esi@p3.test', name: 'ESI Earner', role: 'employee', orgId: ORG_A });

      empHighId = (await db.query(`INSERT INTO public.employees (organisation_id, profile_id, lifecycle_status) VALUES ($1::uuid, $2::uuid, 'active') RETURNING id`, [ORG_A, U_EMP_HIGH])).rows[0].id;
      empEsiId = (await db.query(`INSERT INTO public.employees (organisation_id, profile_id, lifecycle_status) VALUES ($1::uuid, $2::uuid, 'active') RETURNING id`, [ORG_A, U_EMP_ESI])).rows[0].id;

      // High earner: ₹1,00,000/mo gross (Basic 40k, HRA 20k, Allow 40k) -> PF capped 1,800, ESI 0, PT 200, TDS new regime > 0? (12L gross - 75k std ded = 11.25L <= 12L rebate 87A -> TDS = 0!)
      await db.query(
        `INSERT INTO public.employee_salary_assignments (organisation_id, employee_id, annual_ctc, monthly_basic, monthly_hra, monthly_allowances, effective_from)
         VALUES ($1::uuid, $2::uuid, 1200000, 40000, 20000, 40000, '2026-04-01')`,
        [ORG_A, empHighId]
      );
      await db.query(
        `INSERT INTO public.employee_bank_accounts (organisation_id, employee_id, account_holder_name, bank_name, account_number_masked, account_last4, ifsc_code, is_primary)
         VALUES ($1::uuid, $2::uuid, 'High Earner', 'ICICI', 'XXXXXXXX9988', '9988', 'ICIC0000111', TRUE)`,
        [ORG_A, empHighId]
      );
      // ESI earner: ₹18,000/mo gross (Basic 10k, HRA 5k, Allow 3k) -> PF 12% of 10k = 1,200, ESI 0.75% of 18k = 135, PT 0 (KA < 25k), TDS 0
      await db.query(
        `INSERT INTO public.employee_salary_assignments (organisation_id, employee_id, annual_ctc, monthly_basic, monthly_hra, monthly_allowances, effective_from)
         VALUES ($1::uuid, $2::uuid, 216000, 10000, 5000, 3000, '2026-04-01')`,
        [ORG_A, empEsiId]
      );
      // Approved expense claim ₹2,500 for High Earner
      await db.query(
        `INSERT INTO public.expense_claims (organisation_id, user_id, title, category, amount, status, reimbursement_status)
         VALUES ($1::uuid, $2::uuid, 'Broadband', 'equipment', 2500, 'approved', 'unpaid')`,
        [ORG_A, U_EMP_HIGH]
      );
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('PAY-6.2/6.5: calculate_payroll_run applies statutory PF cap, ESI, KA PT slabs, TDS 87A rebate & expense reimbursement', async () => {
    const runId = await asUser(db, U_HR, async () =>
      (await db.query(`SELECT public.calculate_payroll_run('Nov 2026', '2026-11-01', '2026-11-30', '2026-11-30', NULL) AS id`)).rows[0].id
    );
    expect(runId).toBeTruthy();

    const items = await asUser(db, U_HR, async () =>
      (await db.query(`SELECT * FROM public.payroll_run_items WHERE payroll_run_id = $1::uuid`, [runId])).rows
    );
    const high = items.find((i: any) => i.user_id === U_EMP_HIGH);
    const esi = items.find((i: any) => i.user_id === U_EMP_ESI);

    expect(Number(high.gross_earnings)).toBe(100000);
    expect(Number(high.epf_employee)).toBe(1800); // capped at 15,000 * 12%
    expect(Number(high.esi_employee)).toBe(0);
    expect(Number(high.pt_deduction)).toBe(200);
    expect(Number(high.tds_deduction)).toBe(0); // 12L - 75k = 11.25L <= 12L rebate
    expect(Number(high.reimbursements)).toBe(2500);
    expect(Number(high.net_pay)).toBe(100000 + 2500 - 1800 - 200);

    expect(Number(esi.epf_employee)).toBe(1200); // 10,000 * 12%
    expect(Number(esi.esi_employee)).toBe(135); // 18,000 * 0.75%
    expect(Number(esi.pt_deduction)).toBe(0); // KA < 25,000
    expect(Number(esi.net_pay)).toBe(18000 - 1200 - 135);

    // Employee cannot read another employee's payslip
    const empSees = await asUser(db, U_EMP_ESI, async () =>
      (await db.query(`SELECT user_id FROM public.payslips`)).rows
    );
    expect(empSees).toHaveLength(1);
    expect(empSees[0].user_id).toBe(U_EMP_ESI);
  });

  it('PAY-6.2-03: Locked/disbursed payroll run items and payslips cannot be silently mutated or deleted', async () => {
    const run = await asService(db, async () =>
      (await db.query(`SELECT id FROM public.payroll_runs WHERE period = 'Nov 2026'`)).rows[0]
    );
    await asService(db, async () => {
      await db.query(`UPDATE public.payroll_runs SET status = 'disbursed', locked_at = NOW() WHERE id = $1::uuid`, [run.id]);
    });
    await expect(
      asUser(db, U_HR, async () => {
        await db.query(`UPDATE public.payslips SET net_pay = 999999 WHERE payroll_run_id = $1::uuid`, [run.id]);
      })
    ).rejects.toThrow(/locked|disbursed/i);
    await expect(
      asUser(db, U_HR, async () => {
        await db.query(`SELECT public.calculate_payroll_run('Nov 2026', '2026-11-01', '2026-11-30', '2026-11-30', NULL)`);
      })
    ).rejects.toThrow(/locked|disbursed/i);
  });

  it('DOC-8.3-02: Company policy acknowledgements are immutable append-only records', async () => {
    const docId = await asUser(db, U_HR, async () =>
      (await db.query(`INSERT INTO public.company_documents (title, version, requires_ack) VALUES ('Code of Conduct', 1, TRUE) RETURNING id`)).rows[0].id
    );
    const ackId = await asUser(db, U_EMP_ESI, async () =>
      (await db.query(`INSERT INTO public.document_acknowledgements (company_doc_id, user_id, version) VALUES ($1::uuid, $2::uuid, 1) RETURNING id`, [docId, U_EMP_ESI])).rows[0].id
    );
    await expect(
      asService(db, async () => db.query(`DELETE FROM public.document_acknowledgements WHERE id = $1::uuid`, [ackId]))
    ).rejects.toThrow(/append-only/i);
  });
});
