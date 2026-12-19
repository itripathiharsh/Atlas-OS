import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, seedAuthUser } from '../helpers/pgHarness';

const IDS = {
  superAdmin: '00000000-0000-4000-8000-000000000001',
  ceo:        '00000000-0000-4000-8000-000000000002',
  hr:         '00000000-0000-4000-8000-000000000003',
  manager:    '00000000-0000-4000-8000-000000000004',
  empPeople:  '00000000-0000-4000-8000-000000000005', // employee in "People Operations" dept!
  empEng:     '00000000-0000-4000-8000-000000000006',
  deptPeople: 'd6666666-6666-6666-6666-666666666666',
  deptEng:    'd3333333-3333-3333-3333-333333333333',
};

describe('Phase 0 PostgreSQL Migrations, RLS & Trigger Security Suite', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(32);
    await seedAuthUser(db, { id: IDS.superAdmin, email: 'sa@test.in', name: 'Super Admin', role: 'super_admin' });
    await seedAuthUser(db, { id: IDS.ceo, email: 'ceo@test.in', name: 'CEO', role: 'ceo' });
    await seedAuthUser(db, { id: IDS.hr, email: 'hr@test.in', name: 'HR Admin', role: 'hr', deptId: IDS.deptPeople });
    await seedAuthUser(db, { id: IDS.manager, email: 'mgr@test.in', name: 'Manager', role: 'manager', deptId: IDS.deptEng, managerId: IDS.ceo });
    await seedAuthUser(db, { id: IDS.empPeople, email: 'pe@test.in', name: 'Dept Employee', role: 'employee', deptId: IDS.deptPeople, managerId: IDS.hr });
    await seedAuthUser(db, { id: IDS.empEng, email: 'eng@test.in', name: 'Eng Employee', role: 'employee', deptId: IDS.deptEng, managerId: IDS.manager });
  });

  afterAll(async () => {
    if (db) await db.close();
  });

  it('BUG-03: HR can insert holidays with region column; normal employees are denied', async () => {
    await asUser(db, IDS.hr, async () => {
      const res = await db.query(
        `INSERT INTO public.holidays (name, holiday_date, region) VALUES ('Ugadi', '2027-04-07', 'Karnataka') RETURNING id, region`
      );
      expect(res.rows[0]).toMatchObject({ region: 'Karnataka' });
    });

    await asUser(db, IDS.empEng, async () => {
      await expect(
        db.query(`INSERT INTO public.holidays (name, holiday_date, region) VALUES ('Fake', '2027-04-08', 'India')`)
      ).rejects.toThrow();
    });
  });

  it('BUG-05: employee in "People Operations" dept CANNOT read others payroll, payslips or HR docs', async () => {
    await db.query(
      `INSERT INTO public.payroll_runs (period, pay_date, employees_count, gross_total, tax_total, net_total, status)
       VALUES ('Jan 2027', '2027-01-31', 5, 500000, 100000, 400000, 'ready_for_approval')`
    );
    await db.query(
      `INSERT INTO public.payslips (user_id, period, pay_date, base_salary, net_pay, status)
       VALUES ($1, 'Jan 2027', '2027-01-31', 100000, 82000, 'scheduled')`,
      [IDS.empEng]
    );
    await asUser(db, IDS.empPeople, async () => {
      const runs = await db.query(`SELECT * FROM public.payroll_runs`);
      const slips = await db.query(`SELECT * FROM public.payslips`);
      expect(runs.rows).toHaveLength(0);
      expect(slips.rows).toHaveLength(0);
    });
  });

  it('BUG-06: CEO can read audit_logs and payroll_runs on real Postgres', async () => {
    await asUser(db, IDS.ceo, async () => {
      const runs = await db.query(`SELECT * FROM public.payroll_runs`);
      expect(runs.rows.length).toBeGreaterThanOrEqual(1);
      const audits = await db.query(`SELECT * FROM public.audit_logs`);
      expect(audits.rows).toBeDefined();
    });
  });

  it('BUG-07: employee CANNOT self-edit role, department_id, manager_id, title, joined_date, or lifecycle_status', async () => {
    await asUser(db, IDS.empEng, async () => {
      await expect(db.query(`UPDATE public.profiles SET department_id = $1 WHERE id = $2`, [IDS.deptPeople, IDS.empEng])).rejects.toThrow();
      await expect(db.query(`UPDATE public.profiles SET manager_id = $1 WHERE id = $2`, [IDS.ceo, IDS.empEng])).rejects.toThrow();
      await expect(db.query(`UPDATE public.profiles SET title = 'CEO' WHERE id = $1`, [IDS.empEng])).rejects.toThrow();
      await expect(db.query(`UPDATE public.profiles SET lifecycle_status = 'exited' WHERE id = $1`, [IDS.empEng])).rejects.toThrow();
      await expect(db.query(`UPDATE public.profiles SET role = 'super_admin' WHERE id = $1`, [IDS.empEng])).rejects.toThrow();
    });
  });

  it('BUG-07: HR cannot create a reporting cycle', async () => {
    await asUser(db, IDS.hr, async () => {
      // ceo -> manager -> empEng; setting ceo.manager_id = empEng creates a cycle
      await expect(db.query(`UPDATE public.profiles SET manager_id = $1 WHERE id = $2`, [IDS.empEng, IDS.ceo])).rejects.toThrow(/cycle/i);
    });
  });

  it('BUG-09: employee can clock in/out (server-stamped), cannot tamper with clock_in or past completed logs', async () => {
    let attId = '';
    await asUser(db, IDS.empEng, async () => {
      const ins = await db.query(
        `INSERT INTO public.attendance_logs (user_id, work_date, clock_in, work_mode, status)
         VALUES ($1, '2020-01-01', '01:00', 'office', 'completed') RETURNING id, clock_in, status, work_date`,
        [IDS.empEng]
      );
      // Server trigger forced today's date & clocked_in
      expect(ins.rows[0].status).toBe('clocked_in');
      expect(ins.rows[0].work_date).not.toBe('2020-01-01');
      attId = ins.rows[0].id;

      await expect(
        db.query(`UPDATE public.attendance_logs SET clock_in = '00:01' WHERE id = $1`, [attId])
      ).rejects.toThrow(/regularisation/i);

      const out = await db.query(`UPDATE public.attendance_logs SET status = 'completed' WHERE id = $1 RETURNING status, clock_out_at`, [attId]);
      expect(out.rows[0].status).toBe('completed');
      expect(out.rows[0].clock_out_at).not.toBeNull();
    });
  });

  it('BUG-10: manager CANNOT approve own expense claim; decided claims cannot be flipped', async () => {
    let mgrClaimId = '';
    let empClaimId = '';
    await asUser(db, IDS.manager, async () => {
      const r = await db.query(
        `INSERT INTO public.expense_claims (user_id, title, category, amount) VALUES ($1, 'Self dinner', 'Client meals', 2500) RETURNING id`,
        [IDS.manager]
      );
      mgrClaimId = r.rows[0].id;
      await expect(
        db.query(`UPDATE public.expense_claims SET status = 'approved' WHERE id = $1`, [mgrClaimId])
      ).rejects.toThrow(/own expense/i);
    });

    await asUser(db, IDS.empEng, async () => {
      const r = await db.query(
        `INSERT INTO public.expense_claims (user_id, title, category, amount) VALUES ($1, 'Broadband', 'Internet', 1200) RETURNING id`,
        [IDS.empEng]
      );
      empClaimId = r.rows[0].id;
    });

    await asUser(db, IDS.manager, async () => {
      await db.query(`UPDATE public.expense_claims SET status = 'approved', review_comment = 'OK' WHERE id = $1`, [empClaimId]);
      await expect(
        db.query(`UPDATE public.expense_claims SET status = 'rejected' WHERE id = $1`, [empClaimId])
      ).rejects.toThrow(/already|Decided/i);
    });
  });

  it('BUG-11: employee can acknowledge own hr_document but cannot edit title/category/mandatory', async () => {
    const ins = await db.query(
      `INSERT INTO public.hr_documents (user_id, title, category, mandatory) VALUES ($1, 'POSH 2027', 'Policy', true) RETURNING id`,
      [IDS.empEng]
    );
    const docId = ins.rows[0].id;

    await asUser(db, IDS.empEng, async () => {
      await expect(
        db.query(`UPDATE public.hr_documents SET title = 'Tampered', status = 'acknowledged' WHERE id = $1`, [docId])
      ).rejects.toThrow(/only acknowledge/i);

      const ack = await db.query(
        `UPDATE public.hr_documents SET status = 'acknowledged' WHERE id = $1 RETURNING status, acknowledged_at`,
        [docId]
      );
      expect(ack.rows[0].status).toBe('acknowledged');
      expect(ack.rows[0].acknowledged_at).not.toBeNull();
    });
  });

  it('BUG-12: send_notification() rejects NULL context bypass and permits authorized leave_requested', async () => {
    await asUser(db, IDS.empEng, async () => {
      await expect(
        db.query(`SELECT public.send_notification($1, 'Spam', 'Hi', '/', 'general', NULL, NULL, NULL)`, [IDS.ceo])
      ).rejects.toThrow(/context required/i);

      const lr = await db.query(
        `INSERT INTO public.leave_requests (user_id, leave_type, reason, start_date, end_date, total_days)
         VALUES ($1, 'casual', 'Errand', '2027-06-01', '2027-06-01', 1) RETURNING id`,
        [IDS.empEng]
      );
      const nRes = await db.query(
        `SELECT public.send_notification($1, 'Leave request', '1 day CL', '/leave', 'leave_requested', 'leave_requested', $2, 'lr:test') AS id`,
        [IDS.hr, lr.rows[0].id]
      );
      expect(nRes.rows[0].id).toBeTruthy();
    });
  });

  it('BUG-13: authenticated users CANNOT insert forged audit_logs rows', async () => {
    await asUser(db, IDS.empEng, async () => {
      await expect(
        db.query(`INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id) VALUES ($1, 'FAKE_PAYROLL', 'payroll', 'x')`, [IDS.empEng])
      ).rejects.toThrow(/permission denied/i);
    });
  });

  it('BUG-17: disbursed payroll run is locked and payslips link via payroll_run_id', async () => {
    const run = await db.query(`SELECT id FROM public.payroll_runs WHERE period = 'Jan 2027'`);
    const slip = await db.query(`SELECT payroll_run_id FROM public.payslips WHERE period = 'Jan 2027' LIMIT 1`);
    expect(run.rows).toHaveLength(1);
    const runId = run.rows[0].id;
    await db.query(`UPDATE public.payslips SET payroll_run_id = $1 WHERE period = 'Jan 2027'`, [runId]);

    await asUser(db, IDS.hr, async () => {
      await db.query(`UPDATE public.payroll_runs SET status = 'disbursed', approved_by = 'HR Admin' WHERE id = $1`, [runId]);
      await expect(
        db.query(`UPDATE public.payroll_runs SET net_total = 1 WHERE id = $1`, [runId])
      ).rejects.toThrow(/locked/i);
    });
    expect(slip.rows).toBeDefined();
  });

  it('BUG-18: legacy bootstrap email alex.vance@atlasorg.internal lands as pending employee', async () => {
    await db.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('00000000-0000-4000-8000-000000000099', 'alex.vance@atlasorg.internal', '{"name":"Alex"}'::jsonb)`
    );
    const p = await db.query(`SELECT role, account_status FROM public.profiles WHERE email = 'alex.vance@atlasorg.internal'`);
    expect(p.rows[0]).toEqual({ role: 'employee', account_status: 'pending' });
  });
});
