import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const U = {
  admin: '11111111-1111-4111-8111-000000000002', hr: '11111111-1111-4111-8111-000000000003',
  mgr: '11111111-1111-4111-8111-000000000004', emp: '11111111-1111-4111-8111-000000000005',
  lead: '11111111-1111-4111-8111-000000000006',
};
const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '22222222-2222-4222-8222-000000000001';

describe('approvals and connections (063, 064)', () => {
  let db: PGlite;
  let day = 0;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];
  const get = (tbl: string, id: string) => one(`SELECT r.status::text AS status, r.reviewed_by, r.workflow_instance_id AS wf, w.status AS approval, w.payload FROM public.${tbl} r LEFT JOIN public.workflow_instances w ON w.id = r.workflow_instance_id WHERE r.id = $1`, [id]);
  const decide = (who: string, wf: string, d: string, c: string | null = null) => asUser(db, who, async () => (await one(`SELECT public.decide_workflow_step($1, $2, $3) AS r`, [wf, d, c])).r);
  const leave = async () => {
    const d = `2026-11-${String(++day + 1).padStart(2, '0')}`;
    return (await asUser(db, U.emp, () => one(`INSERT INTO public.leave_requests (user_id, leave_type, reason, start_date, end_date, total_days) VALUES ($1, 'casual', 'Family', $2, $2, 1) RETURNING id`, [U.emp, d]))).id as string;
  };

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: U.admin, email: 'ad@t.in', name: 'Admin', role: 'admin' });
    await seedAuthUser(db, { id: U.hr, email: 'hr@t.in', name: 'HR', role: 'hr' });
    await seedAuthUser(db, { id: U.mgr, email: 'mg@t.in', name: 'Mgr', role: 'manager' });
    await seedAuthUser(db, { id: U.lead, email: 'tl@t.in', name: 'Lead', role: 'team_lead' });
    await seedAuthUser(db, { id: U.emp, email: 'e1@t.in', name: 'Emp', role: 'employee', managerId: U.mgr });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('leave lands in the manager’s inbox, and approving there approves the leave', async () => {
    const id = await leave();
    const before = await get('leave_requests', id);
    expect(before).toMatchObject({ status: 'pending', approval: 'pending' });
    expect(before.payload).toMatchObject({ requester_name: 'Emp', leave_type: 'casual', reason: 'Family' });
    expect((await one(`SELECT assigned_approver_id AS a FROM public.workflow_step_actions WHERE instance_id = $1`, [before.wf])).a).toBe(U.mgr);
    await expect(decide(U.emp, before.wf, 'approved')).rejects.toThrow(/Self-approval/);
    await expect(decide(U.lead, before.wf, 'approved')).rejects.toThrow(/not authorized/);
    expect(await decide(U.mgr, before.wf, 'approved')).toBe('approved');
    expect(await get('leave_requests', id)).toMatchObject({ status: 'approved', reviewed_by: U.mgr });
    expect((await one(`SELECT count(*)::int AS n FROM public.leave_balance_ledger WHERE reference_id = $1`, [id])).n).toBe(1);
  });

  it('rejecting in the inbox needs a reason and passes it on', async () => {
    const id = await leave();
    const { wf } = await get('leave_requests', id);
    await expect(decide(U.mgr, wf, 'rejected')).rejects.toThrow(/reason/);
    await decide(U.mgr, wf, 'rejected', 'Release week');
    expect(await one(`SELECT status::text AS status, review_comment FROM public.leave_requests WHERE id = $1`, [id])).toEqual({ status: 'rejected', review_comment: 'Release week' });
  });

  it('deciding or cancelling on the leave screen closes the approval', async () => {
    const a = await leave();
    await asUser(db, U.hr, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [a]));
    expect((await get('leave_requests', a)).approval).toBe('approved');
    const b = await leave();
    await asUser(db, U.emp, () => db.query(`UPDATE public.leave_requests SET status = 'cancelled' WHERE id = $1`, [b]));
    expect((await get('leave_requests', b)).approval).toBe('cancelled');
    expect((await one(`SELECT count(*)::int AS n FROM public.workflow_step_actions s JOIN public.workflow_instances i ON i.id = s.instance_id WHERE i.status <> 'pending' AND s.decision = 'pending'`)).n).toBe(0);
  });

  it('a stand-in approver who is not a manager can decide', async () => {
    await asService(db, () => db.query(`INSERT INTO public.workflow_delegations (organisation_id, delegator_id, delegate_id, entity_types, starts_on, ends_on) VALUES ($1, $2, $3, ARRAY['leave_request'], CURRENT_DATE - 1, CURRENT_DATE + 1)`, [ORG_A, U.mgr, U.lead]));
    const id = await leave();
    const { wf } = await get('leave_requests', id);
    expect(await decide(U.lead, wf, 'approved')).toBe('approved');
    expect(await get('leave_requests', id)).toMatchObject({ status: 'approved', reviewed_by: U.lead });
  });

  it('overtime and attendance corrections work the same way', async () => {
    const ot = await asUser(db, U.emp, () => one(`INSERT INTO public.overtime_requests (user_id, work_date, requested_minutes, reason) VALUES ($1, '2026-11-03', 90, 'Release') RETURNING id`, [U.emp]));
    await decide(U.mgr, (await get('overtime_requests', ot.id)).wf, 'approved');
    expect(await get('overtime_requests', ot.id)).toMatchObject({ status: 'approved', reviewed_by: U.mgr });
    expect((await one(`SELECT approved_minutes AS m FROM public.overtime_requests WHERE id = $1`, [ot.id])).m).toBe(90);

    const reg = await asUser(db, U.emp, () => one(`INSERT INTO public.attendance_regularisations (user_id, work_date, requested_clock_in, requested_clock_out, reason) VALUES ($1, '2026-11-04', '09:30', '18:30', 'Forgot') RETURNING id`, [U.emp]));
    await decide(U.mgr, (await get('attendance_regularisations', reg.id)).wf, 'approved');
    expect((await get('attendance_regularisations', reg.id)).status).toBe('approved');
    expect((await one(`SELECT clock_out FROM public.attendance_logs WHERE user_id = $1 AND work_date = '2026-11-04'`, [U.emp])).clock_out).toBe('18:30');
  });

  it('an expense needs the manager and then finance, on either screen', async () => {
    const c = await asUser(db, U.emp, () => one(`INSERT INTO public.expense_claims (user_id, title, category, amount) VALUES ($1, 'Hotel', 'travel', 4000) RETURNING id`, [U.emp]));
    await asUser(db, U.mgr, () => db.query(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [c.id]));
    const mid = await get('expense_claims', c.id);
    expect(mid.status).toBe('pending');
    expect((await one(`SELECT current_step_order AS s FROM public.workflow_instances WHERE id = $1`, [mid.wf])).s).toBe(2);
    await expect(decide(U.mgr, mid.wf, 'approved')).rejects.toThrow(/not authorized/);
    // Approving again on the Expenses screen must not stand in for finance.
    await expect(asUser(db, U.mgr, () => db.query(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [c.id]))).rejects.toThrow(/Finance has to approve/);
    expect(await decide(U.admin, mid.wf, 'approved')).toBe('approved');
    expect(await get('expense_claims', c.id)).toMatchObject({ status: 'approved', reviewed_by: U.admin });
  });

  it('each company keeps its own Leadwise connection and key', async () => {
    await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Company B', 'company-b')`, [ORG_B]);
    await asService(db, async () => {
      for (const [org, key] of [[ORG_A, 'key-a'], [ORG_B, 'key-b']]) {
        await db.query(`INSERT INTO public.org_extensions (organisation_id, extension_id, enabled) VALUES ($1, 'leadwise', TRUE) ON CONFLICT (organisation_id, extension_id) DO UPDATE SET enabled = TRUE`, [org]);
        await db.query(`INSERT INTO public.extension_secrets (organisation_id, extension_id, api_key_encrypted) VALUES ($1, 'leadwise', $2) ON CONFLICT (organisation_id, extension_id) DO UPDATE SET api_key_encrypted = EXCLUDED.api_key_encrypted`, [org, key]);
      }
      await db.query(`DELETE FROM public.org_extensions WHERE organisation_id = $1`, [ORG_B]);
    });
    expect((await db.query(`SELECT api_key_encrypted AS k FROM public.extension_secrets`)).rows).toEqual([{ k: 'key-a' }]);
    expect((await asUser(db, U.emp, () => db.query(`SELECT extension_id FROM public.org_extensions WHERE enabled`))).rows).toEqual([{ extension_id: 'leadwise' }]);
  });
});
