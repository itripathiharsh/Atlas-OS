import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

/** Each case is something a signed-in person could do by calling the API directly before migration 061. */
const U = {
  sa: '11111111-1111-4111-8111-000000000001', admin: '11111111-1111-4111-8111-000000000002',
  hr: '11111111-1111-4111-8111-000000000003', mgr: '11111111-1111-4111-8111-000000000004',
  emp: '11111111-1111-4111-8111-000000000005', emp2: '11111111-1111-4111-8111-000000000006',
  hrB: '11111111-1111-4111-8111-000000000007',
};
const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '22222222-2222-4222-8222-000000000001';

describe('security holes (061)', () => {
  let db: PGlite;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Company B', 'company-b')`, [ORG_B]);
    await seedAuthUser(db, { id: U.sa, email: 'sa@t.in', name: 'SA', role: 'super_admin' });
    await seedAuthUser(db, { id: U.admin, email: 'ad@t.in', name: 'Admin', role: 'admin' });
    await seedAuthUser(db, { id: U.hr, email: 'hr@t.in', name: 'HR', role: 'hr' });
    await seedAuthUser(db, { id: U.mgr, email: 'mg@t.in', name: 'Mgr', role: 'manager' });
    await seedAuthUser(db, { id: U.emp, email: 'e1@t.in', name: 'Emp', role: 'employee', managerId: U.mgr });
    await seedAuthUser(db, { id: U.emp2, email: 'e2@t.in', name: 'Emp2', role: 'employee' });
    await seedAuthUser(db, { id: U.hrB, email: 'hb@t.in', name: 'HR B', role: 'hr', orgId: ORG_B });
    for (const addon of ['performance_okrs', 'atlas_learn', 'hirewise']) {
      for (const org of [ORG_A, ORG_B]) {
        await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, $2, TRUE)
          ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [org, addon]);
      }
    }
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('overtime starts pending at the company rate, and nobody approves their own', async () => {
    const row = await asUser(db, U.mgr, () => one(
      `INSERT INTO public.overtime_requests (user_id, work_date, requested_minutes, approved_minutes, multiplier, reason, status)
       VALUES ($1, '2026-12-01', 60, 600, 9, 'x', 'approved') RETURNING id, status, approved_minutes, multiplier`, [U.mgr]));
    expect(row).toMatchObject({ status: 'pending', approved_minutes: null, multiplier: '1.50' });
    await expect(asUser(db, U.mgr, () => db.query(`UPDATE public.overtime_requests SET status = 'approved' WHERE id = $1`, [row.id]))).rejects.toThrow(/your own overtime/);
    await asUser(db, U.hr, () => db.query(`UPDATE public.overtime_requests SET status = 'approved', approved_minutes = 500 WHERE id = $1`, [row.id]));
    expect(await one(`SELECT status, approved_minutes, reviewed_by FROM public.overtime_requests WHERE id = $1`, [row.id]))
      .toEqual({ status: 'approved', approved_minutes: 60, reviewed_by: U.hr });
    await expect(asUser(db, U.hr, () => db.query(`UPDATE public.overtime_requests SET status = 'rejected' WHERE id = $1`, [row.id]))).rejects.toThrow(/already been approved/);
  });

  it('employees can only fill in their own part of a review', async () => {
    const r = await asService(db, () => one(`INSERT INTO public.performance_reviews (employee_id, reviewer_id, cycle, due_date) VALUES ($1, $2, 'H2', '2026-12-31') RETURNING id`, [U.emp, U.mgr]));
    await expect(asUser(db, U.emp, () => db.query(`UPDATE public.performance_reviews SET rating = '5 - Outstanding' WHERE id = $1`, [r.id]))).rejects.toThrow(/manager part/);
    await asUser(db, U.emp, () => db.query(`UPDATE public.performance_reviews SET self_status = 'submitted' WHERE id = $1`, [r.id]));
    await asUser(db, U.mgr, () => db.query(`UPDATE public.performance_reviews SET rating = '4', manager_status = 'completed' WHERE id = $1`, [r.id]));
    expect(await one(`SELECT self_status, rating FROM public.performance_reviews WHERE id = $1`, [r.id])).toEqual({ self_status: 'submitted', rating: '4' });
  });

  it('only a manager can put someone on a plan, and only their own report', async () => {
    const pip = (who: string, target: string) => asUser(db, who, () => db.query(
      `INSERT INTO public.perf_pips (employee_id, manager_id, title, objectives, expected_outcomes, review_date) VALUES ($1, $2, 't', 'o', 'e', '2027-01-01')`, [target, who]));
    await expect(pip(U.emp, U.mgr)).rejects.toThrow(/row-level security/);
    await expect(pip(U.mgr, U.emp2)).rejects.toThrow(/row-level security/);
    await expect(pip(U.mgr, U.emp)).resolves.toBeTruthy();
  });

  it('nobody adds key results to another person’s goal', async () => {
    const g = await asService(db, () => one(`INSERT INTO public.performance_goals (owner_id, title, cycle) VALUES ($1, 'G', 'H2') RETURNING id`, [U.emp]));
    const kr = (who: string) => asUser(db, who, () => db.query(`INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type) VALUES ($1, $2, 'KR', 'numeric')`, [g.id, who]));
    await expect(kr(U.emp2)).rejects.toThrow(/row-level security/);
    await expect(kr(U.emp)).resolves.toBeTruthy();
  });

  it('courses cannot be self-marked finished, and certificates and events cannot be forged', async () => {
    const c = await asUser(db, U.hr, () => one(`INSERT INTO public.lms_courses (title, status) VALUES ('POSH', 'published') RETURNING id`));
    const enrol = (status: string, pct: number) => asUser(db, U.emp, () => db.query(`INSERT INTO public.lms_enrollments (course_id, user_id, status, progress_pct) VALUES ($1, $2, $3, $4)`, [c.id, U.emp, status, pct]));
    await expect(enrol('completed', 100)).rejects.toThrow(/row-level security/);
    await expect(enrol('enrolled', 0)).resolves.toBeTruthy();
    await expect(asUser(db, U.emp, () => db.query(`SELECT public._maybe_issue_lms_certificate($1, $2, $3)`, [ORG_A, c.id, U.emp2]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, U.emp, () => db.query(`SELECT public._fanout_integration_event($1, 'x', 'k', '{}'::jsonb)`, [ORG_A]))).rejects.toThrow(/permission denied/);

    // The normal way still works, and repeating a lesson does not undo a finished course.
    const l = await asUser(db, U.hr, () => one(`INSERT INTO public.lms_lessons (course_id, title, content_type, content_body) VALUES ($1, 'L1', 'text', 'Read me') RETURNING id`, [c.id]));
    await asUser(db, U.emp, () => db.query(`SELECT public.complete_lms_lesson($1)`, [l.id]));
    await asUser(db, U.hr, () => db.query(`INSERT INTO public.lms_lessons (course_id, title, content_type, content_body) VALUES ($1, 'L2', 'text', 'New')`, [c.id]));
    await asUser(db, U.emp, () => db.query(`SELECT public.complete_lms_lesson($1)`, [l.id]));
    expect((await one(`SELECT status FROM public.lms_enrollments WHERE course_id = $1 AND user_id = $2`, [c.id, U.emp])).status).toBe('completed');
    expect((await one(`SELECT count(*)::int AS n FROM public.lms_certificates WHERE course_id = $1`, [c.id])).n).toBe(1);
  });

  it('one company cannot change another company’s people', async () => {
    await expect(asUser(db, U.hrB, () => db.query(`SELECT public.adjust_leave_balance($1, 'annual', 5, 'hr_adjustment', 'x')`, [U.emp]))).rejects.toThrow(/not in your organisation/);
    const c = await asUser(db, U.hrB, () => one(`INSERT INTO public.lms_courses (title, status) VALUES ('B course', 'published') RETURNING id`));
    await expect(asUser(db, U.hrB, () => db.query(`SELECT public.assign_lms_course_for_gap($1, $2)`, [U.emp, c.id]))).rejects.toThrow(/not in your organisation/);
    await asUser(db, U.hr, () => db.query(`SELECT public.adjust_leave_balance($1, 'annual', 5, 'hr_adjustment', 'x')`, [U.emp]));
  });

  it('only a super admin can change a super admin', async () => {
    await expect(asUser(db, U.admin, () => db.query(`UPDATE public.profiles SET role = 'employee' WHERE id = $1`, [U.sa]))).rejects.toThrow(/super administrator/);
    await expect(asUser(db, U.admin, () => db.query(`UPDATE public.profiles SET account_status = 'deactivated' WHERE id = $1`, [U.sa]))).rejects.toThrow(/super administrator/);
    await asUser(db, U.admin, () => db.query(`UPDATE public.profiles SET role = 'team_lead' WHERE id = $1`, [U.emp2]));
    expect((await one(`SELECT role FROM public.profiles WHERE id = $1`, [U.emp2])).role).toBe('team_lead');
  });

  it('HR can close a leaver’s account, but not an admin’s, and not without an exit', async () => {
    const close = (id: string, life: string) => asUser(db, U.hr, () => db.query(`UPDATE public.profiles SET account_status = 'deactivated', lifecycle_status = $2 WHERE id = $1`, [id, life]));
    await expect(close(U.admin, 'exited')).rejects.toThrow(/Insufficient privileges/);
    await expect(close(U.emp2, 'active')).rejects.toThrow(/Insufficient privileges/);
    await close(U.emp2, 'exited');
    const e = await one(`SELECT p.account_status, e.lifecycle_status, e.last_working_date FROM public.profiles p JOIN public.employees e ON e.profile_id = p.id WHERE p.id = $1`, [U.emp2]);
    expect(e.account_status).toBe('deactivated');
    expect(e.lifecycle_status).toBe('exited');
    expect(e.last_working_date).toBeTruthy();
  });

  it('a candidate cannot be added as already hired', async () => {
    const add = (stage: string) => asUser(db, U.hr, () => db.query(`INSERT INTO public.candidates (name, email, role_title, stage) VALUES ('C', 'c@x.in', 'Dev', $1)`, [stage]));
    await expect(add('hired')).rejects.toThrow(/start at Applied/);
    await expect(add('applied')).resolves.toBeTruthy();
  });
});
