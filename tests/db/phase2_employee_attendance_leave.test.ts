import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const U_HR = '22222222-0000-4000-8000-000000000001';
const U_MGR = '22222222-0000-4000-8000-000000000002';
const U_EMP1 = '22222222-0000-4000-8000-000000000003';
const U_EMP2 = '22222222-0000-4000-8000-000000000004';

describe('Phase 2 — Employees, Masked PII, Lifecycle, Attendance/Shifts/OT, Leave Ledger (Real Postgres)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(34);
    await asService(db, async () => {
      await seedAuthUser(db, { id: U_HR, email: 'hr@p2.test', name: 'HR Admin', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_MGR, email: 'mgr@p2.test', name: 'Manager', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: U_EMP1, email: 'emp1@p2.test', name: 'Emp One', role: 'employee', managerId: U_MGR, orgId: ORG_A });
      await seedAuthUser(db, { id: U_EMP2, email: 'emp2@p2.test', name: 'Emp Two', role: 'employee', managerId: U_MGR, orgId: ORG_A });

      await db.query(`INSERT INTO public.employees (organisation_id, profile_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT (profile_id) DO NOTHING`, [ORG_A, U_HR]);
      await db.query(`INSERT INTO public.employees (organisation_id, profile_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT (profile_id) DO NOTHING`, [ORG_A, U_MGR]);
      await db.query(`INSERT INTO public.employees (organisation_id, profile_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT (profile_id) DO NOTHING`, [ORG_A, U_EMP1]);
      await db.query(`INSERT INTO public.employees (organisation_id, profile_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT (profile_id) DO NOTHING`, [ORG_A, U_EMP2]);

      const emp1 = (await db.query(`SELECT id FROM public.employees WHERE profile_id = $1::uuid`, [U_EMP1])).rows[0].id;
      await db.query(
        `INSERT INTO public.employee_statutory_ids (organisation_id, employee_id, pan_masked, uan_masked, tax_regime)
         VALUES ($1::uuid, $2::uuid, 'XXXXX1234F', 'XXXX-XXXX-9012', 'new')`,
        [ORG_A, emp1]
      );
      await db.query(
        `INSERT INTO public.employee_bank_accounts (organisation_id, employee_id, account_holder_name, bank_name, account_number_masked, account_last4, ifsc_code, is_primary)
         VALUES ($1::uuid, $2::uuid, 'Emp One', 'HDFC Bank', 'XXXXXXXX4321', '4321', 'HDFC0001234', TRUE)`,
        [ORG_A, emp1]
      );
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('EMP-3.2-06/10: Auto employee code works; peer cannot read sensitive PII; audited RPC logs SENSITIVE_PII_VIEWED', async () => {
    const empRow = await asUser(db, U_EMP1, async () =>
      (await db.query(`SELECT employee_code FROM public.employees WHERE profile_id = $1::uuid`, [U_EMP1])).rows[0]
    );
    expect(empRow.employee_code).toMatch(/^EMP-\d{4}$/);

    // Peer cannot read emp1's statutory IDs via direct SELECT
    const peerRead = await asUser(db, U_EMP2, async () =>
      (await db.query(`SELECT * FROM public.employee_statutory_ids`)).rows
    );
    expect(peerRead).toHaveLength(0);

    // Peer RPC call denied
    await expect(
      asUser(db, U_EMP2, async () => db.query(`SELECT public.get_employee_sensitive_masked($1::uuid)`, [U_EMP1]))
    ).rejects.toThrow(/insufficient privileges/i);

    // HR RPC succeeds and writes audit log
    const masked = await asUser(db, U_HR, async () =>
      (await db.query(`SELECT public.get_employee_sensitive_masked($1::uuid) AS data`, [U_EMP1])).rows[0].data
    );
    expect(masked.pan_masked).toBe('XXXXX1234F');
    expect(masked.account_last4).toBe('4321');
    const audits = await asService(db, async () =>
      (await db.query(`SELECT action FROM public.audit_logs WHERE action = 'SENSITIVE_PII_VIEWED'`)).rows
    );
    expect(audits.length).toBeGreaterThanOrEqual(1);
  });

  it('EMP-3.3-03: Lifecycle event updates employee, appends immutable history, blocks client mutation', async () => {
    const histId = await asUser(db, U_HR, async () =>
      (await db.query(`SELECT public.record_lifecycle_event($1::uuid, 'confirmed', '2026-12-01', '{"lifecycle_status":"active"}'::jsonb, 'Passed probation') AS id`, [U_EMP1])).rows[0].id
    );
    expect(histId).toBeTruthy();

    await expect(
      asUser(db, U_HR, async () => db.query(`DELETE FROM public.employment_history WHERE id = $1::uuid`, [histId]))
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asService(db, async () => db.query(`DELETE FROM public.employment_history WHERE id = $1::uuid`, [histId]))
    ).rejects.toThrow(/append-only/i);
  });

  it('ATT-4.3-01: Regularisation forbids self-approval and syncs approved correction into attendance_logs', async () => {
    const regId = await asUser(db, U_EMP1, async () =>
      (await db.query(
        `INSERT INTO public.attendance_regularisations (user_id, work_date, requested_clock_in, requested_clock_out, requested_work_mode, reason)
         VALUES ($1::uuid, '2026-12-10', '09:30', '18:30', 'field', 'Client site visit') RETURNING id`,
        [U_EMP1]
      )).rows[0].id
    );

    // Self-approve blocked by RLS (0 rows affected) AND trigger (verified below)
    const selfRes = await asUser(db, U_EMP1, async () =>
      db.query(`UPDATE public.attendance_regularisations SET status = 'approved' WHERE id = $1::uuid`, [regId])
    );
    expect(selfRes.affectedRows ?? selfRes.rowCount ?? 0).toBe(0);
    const stillPending = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.attendance_regularisations WHERE id = $1::uuid`, [regId])).rows[0].status
    );
    expect(stillPending).toBe('pending');

    // Manager approves -> syncs attendance_logs
    await asUser(db, U_MGR, async () => {
      await db.query(`UPDATE public.attendance_regularisations SET status = 'approved', review_comment = 'Verified' WHERE id = $1::uuid`, [regId]);
    });

    const log = await asService(db, async () =>
      (await db.query(`SELECT clock_in, clock_out, work_mode, hours_worked FROM public.attendance_logs WHERE user_id = $1::uuid AND work_date = '2026-12-10'`, [U_EMP1])).rows[0]
    );
    expect(log.clock_in).toBe('09:30');
    expect(log.work_mode).toBe('field');
    expect(Number(log.hours_worked)).toBe(9);
  });

  it('ATT-4.4/4.5: compute_daily_attendance calculates shift lateness, breaks, and overtime server-side', async () => {
    await asService(db, async () => {
      const shiftId = (await db.query(`SELECT id FROM public.shifts WHERE organisation_id = $1::uuid AND code = 'GEN'`, [ORG_A])).rows[0].id;
      await db.query(`INSERT INTO public.shift_assignments (organisation_id, user_id, shift_id, effective_from) VALUES ($1::uuid, $2::uuid, $3::uuid, '2026-01-01')`, [ORG_A, U_EMP2, shiftId]);
      const logId = (await db.query(
        `INSERT INTO public.attendance_logs (organisation_id, user_id, work_date, clock_in, clock_out, work_mode, hours_worked, status)
         VALUES ($1::uuid, $2::uuid, '2026-12-11', '10:00', '21:00', 'office', 11, 'completed') RETURNING id`,
        [ORG_A, U_EMP2]
      )).rows[0].id;
      await db.query(
        `INSERT INTO public.attendance_breaks (organisation_id, attendance_log_id, user_id, break_type, duration_minutes)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'lunch', 60)`,
        [ORG_A, logId, U_EMP2]
      );
    });

    const calc = await asService(db, async () =>
      (await db.query(`SELECT public.compute_daily_attendance($1::uuid, '2026-12-11') AS res`, [U_EMP2])).rows[0].res
    );
    // 10:00 -> 21:00 = 11h - 1h break = 10h; vs 9h shift -> 60m OT; 30m after 09:30 - 15m grace -> 15m late
    expect(Number(calc.hours_worked)).toBe(10);
    expect(calc.break_minutes).toBe(60);
    expect(calc.late_minutes).toBe(15);
    expect(calc.overtime_minutes).toBe(60);
    expect(calc.attendance_status).toBe('late');
  });

  it('LEV-5.2/5.3: Working days exclude holidays/weekends; leave approval auto-debits immutable ledger; peer calendar hides reason', async () => {
    await asService(db, async () => {
      await db.query(
        `INSERT INTO public.holidays (organisation_id, name, holiday_date, holiday_type, region) VALUES ($1::uuid, 'Founders Day', '2026-12-16', 'national', 'Global')`,
        [ORG_A]
      );
    });

    // Mon Dec 14 to Fri Dec 18 = 5 weekdays - 1 holiday (Wed Dec 16) = 4 working days
    const wd = await asUser(db, U_EMP1, async () =>
      Number((await db.query(`SELECT public.calculate_leave_working_days($1::uuid, '2026-12-14', '2026-12-18', FALSE, TRUE, TRUE, FALSE) AS d`, [U_EMP1])).rows[0].d)
    );
    expect(wd).toBe(4);

    // HR grants opening balance 12 days via atomic RPC
    await asUser(db, U_HR, async () => {
      await db.query(`SELECT public.adjust_leave_balance($1::uuid, 'annual', 12, 'opening', 'FY26 opening')`, [U_EMP1]);
    });

    // Emp1 submits private leave request
    const lvId = await asUser(db, U_EMP1, async () =>
      (await db.query(
        `INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, working_days_count, reason, status)
         VALUES ($1::uuid, 'annual', '2026-12-14', '2026-12-18', 5, 4, 'Private medical procedure', 'pending') RETURNING id`,
        [U_EMP1]
      )).rows[0].id
    );

    // Manager approves -> auto-debits 4 working days
    await asUser(db, U_MGR, async () => {
      await db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1::uuid`, [lvId]);
    });

    const bal = await asService(db, async () =>
      (await db.query(`SELECT total_days, used_days FROM public.leave_balances WHERE user_id = $1::uuid AND leave_type = 'annual'`, [U_EMP1])).rows[0]
    );
    expect(Number(bal.total_days)).toBe(12);
    expect(Number(bal.used_days)).toBe(4);

    // Privacy-safe team calendar returns dates/status WITHOUT reason column
    const cal = await asUser(db, U_EMP2, async () =>
      (await db.query(`SELECT * FROM public.get_team_leave_calendar('2026-12-01', '2026-12-31')`)).rows
    );
    expect(cal.length).toBeGreaterThanOrEqual(1);
    expect(cal[0].reason).toBeUndefined();
  });
});
