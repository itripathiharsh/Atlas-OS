import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `74747474-7474-4747-8747-00000000000${n}`;
const HR = id(1), MGR = id(2), ANYA = id(3), RAVI = id(4), NEW = id(5), GUEST = id(6), GONE = id(7);
const ORG = '00000000-0000-4000-8000-000000000001';
// 2027: 26 January is a Tuesday and a holiday here. 30 and 31 January are a weekend.

/** Leave balances, codes, lateness and people numbers that agree with real records (074). */
describe('logic check (074)', () => {
  let db: PGlite;
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const ask = async (who: string, type: string, from: string, to: string) =>
    (await as(who, `INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, reason) VALUES ($1, $2::text::public.leave_type, $3::date, $4::date, $4::date - $3::date + 1, 'x') RETURNING id, working_days_count AS days`, [who, type, from, to]))[0];
  const approve = (leave: string) => as(HR, `UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [leave]);
  const balance = async (who: string, type: string) => {
    const b = (await root('SELECT total_days, used_days FROM public.leave_balances WHERE user_id = $1 AND leave_type = $2', [who, type]))[0];
    return b && { total: Number(b.total_days), used: Number(b.used_days) };
  };

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[HR, 'Hema HR', 'hr'], [MGR, 'Manoj M', 'manager'], [ANYA, 'Anya Rao', 'employee'], [RAVI, 'Ravi Das', 'employee'], [GUEST, 'Gita Guest', 'guest'], [GONE, 'Gopal Gone', 'employee']]) {
      await seedAuthUser(db, { id: i, email: `${i}@c.in`, name, role: role as any });
    }
    await root(`UPDATE public.profiles SET joined_date = '2024-04-01', manager_id = $1 WHERE id = ANY ($2::uuid[])`, [MGR, [ANYA, RAVI, GONE]]);
    await root(`UPDATE public.employees SET joining_date = '2024-04-01' WHERE profile_id = ANY ($1::uuid[])`, [[HR, MGR, ANYA, RAVI, GONE]]);
    await root(`INSERT INTO public.holidays (name, holiday_date) VALUES ('Republic Day', '2027-01-26') ON CONFLICT DO NOTHING`);
    await root(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'people_intelligence', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('the days HR sets reach everyone who works here, and changing them adds only the difference', async () => {
    await expect(as(ANYA, `SELECT public.set_yearly_leave('annual', 99)`)).rejects.toThrow(/Only HR/);
    await as(HR, `SELECT public.set_yearly_leave('annual', 18)`);
    expect(await balance(ANYA, 'annual')).toEqual({ total: 18, used: 0 });
    expect(await balance(GUEST, 'annual')).toBeUndefined();
    await as(HR, `SELECT public.adjust_leave_balance($1, 'annual', 2, 'hr_adjustment', 'Worked on Diwali')`, [ANYA]);
    await as(HR, `SELECT public.set_yearly_leave('annual', 20)`);
    expect(await balance(ANYA, 'annual')).toEqual({ total: 22, used: 0 });
    expect(await balance(RAVI, 'annual')).toEqual({ total: 20, used: 0 });
    await expect(as(HR, `SELECT public.set_yearly_leave('unpaid', 5)`)).rejects.toThrow(/no yearly days/);
  });

  it('someone who joins in the year starts with a share, not with nothing', async () => {
    const months = Number((await root(`SELECT 13 - EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'Asia/Kolkata')) AS n`))[0].n);
    await seedAuthUser(db, { id: NEW, email: `${NEW}@c.in`, name: 'Neha New', role: 'employee' });
    const share = (await root(`SELECT total_days FROM public.leave_balances WHERE user_id = $1 AND leave_type = 'annual'`, [NEW]))[0];
    const joined = (await root('SELECT joining_date FROM public.employees WHERE profile_id = $1', [NEW]))[0]?.joining_date;
    expect(Number(share.total_days)).toBe(joined ? Math.round((20 * months) / 12 * 2) / 2 : 20);
    expect((await root(`SELECT public._leave_share(18, (date_trunc('year', NOW()) + INTERVAL '9 months')::date) AS n`))[0].n).toBe('4.5');
    expect((await root(`SELECT public._leave_share(18, '2020-10-01') AS n`))[0].n).toBe('18');
  });

  it('paternity leave has its own balance and does not eat unpaid or earned leave', async () => {
    const l = await ask(RAVI, 'paternity', '2027-02-01', '2027-02-05');
    await approve(l.id);
    expect(await balance(RAVI, 'paternity')).toEqual({ total: 0, used: 5 });
    expect(await balance(RAVI, 'unpaid')).toBeUndefined();
    expect(await balance(RAVI, 'annual')).toEqual({ total: 20, used: 0 });
    await as(HR, `SELECT public.adjust_leave_balance($1, 'comp_off', 1, 'hr_adjustment', 'Worked a Sunday')`, [RAVI]);
    expect(await balance(RAVI, 'comp_off')).toEqual({ total: 1, used: 0 });
  });

  it('nobody can ask for more than they have, and waiting requests count', async () => {
    await as(HR, `SELECT public.set_yearly_leave('casual', 5)`);
    await ask(ANYA, 'casual', '2027-03-01', '2027-03-03');
    await expect(ask(ANYA, 'casual', '2027-03-08', '2027-03-10')).rejects.toThrow(/You have 2 day.*needs 3/);
    expect(Number((await ask(ANYA, 'casual', '2027-03-08', '2027-03-09')).days)).toBe(2);
    expect(Number((await ask(ANYA, 'unpaid', '2027-04-05', '2027-04-09')).days)).toBe(5);
    expect(Number((await ask(ANYA, 'maternity', '2027-05-03', '2027-10-29')).days)).toBeGreaterThan(100);
  });

  it('leave on days that are already off is refused', async () => {
    await expect(ask(ANYA, 'annual', '2027-01-30', '2027-01-31')).rejects.toThrow(/already days off/);
    await expect(ask(ANYA, 'annual', '2027-01-26', '2027-01-26')).rejects.toThrow(/already days off/);
    expect(Number((await ask(ANYA, 'annual', '2027-01-25', '2027-01-27')).days)).toBe(2);
  });

  it('coming in at 11 is late on a working day and never on a holiday or weekend', async () => {
    const day = async (d: string) => (await root(`INSERT INTO public.attendance_logs (user_id, work_date, clock_in, clock_out, work_mode, status, hours_worked) VALUES ($1, $2, '11:00', '19:00', 'office', 'completed', 8) RETURNING late_minutes > 0 AS late, attendance_status AS s`, [RAVI, d]))[0];
    expect(await day('2027-01-25')).toEqual({ late: true, s: 'late' });
    expect(await day('2027-01-26')).toEqual({ late: false, s: 'present' });
    expect(await day('2027-01-30')).toEqual({ late: false, s: 'present' });
  });

  it('codes go up by one and stay inside the company', async () => {
    const code = async () => (await as(MGR, `SELECT public.next_record_code('decisions', 'DEC') AS c`))[0].c;
    const first = await code();
    expect(first).toMatch(/^DEC-\d+$/);
    await root(`INSERT INTO public.decisions (code, author_id, title, context, impact) VALUES ($1, $2, 't', '', '')`, [first, MGR]);
    expect(await code()).toBe(`DEC-${Number(first.slice(4)) + 1}`);
    await expect(as(GUEST, `SELECT public.next_record_code('decisions', 'DEC')`)).rejects.toThrow(/Only staff/);
    await expect(as(MGR, `SELECT public.next_record_code('profiles', 'DEC')`)).rejects.toThrow(/Unknown/);
  });

  it('a task and a project can have no due date', async () => {
    const p = (await root(`INSERT INTO public.projects (name, category, description, owner_id) VALUES ('P', 'operations', '', $1) RETURNING id, deadline`, [MGR]))[0];
    expect(p.deadline).toBeNull();
    expect((await root(`INSERT INTO public.tasks (project_id, title) VALUES ($1, 'T') RETURNING due_date`, [p.id]))[0].due_date).toBeNull();
  });

  it('people numbers: absence from leave, exits only in the period, headcount without leavers', async () => {
    await as(ANYA, `UPDATE public.leave_requests SET status = 'cancelled' WHERE user_id = $1 AND status = 'pending'`, [ANYA]);
    await as(ANYA, `INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, reason) VALUES ($1, 'sick', '2027-06-07', '2027-06-08', 2, 'fever')`, [ANYA]);
    await as(HR, `UPDATE public.leave_requests SET status = 'approved' WHERE user_id = $1 AND leave_type = 'sick'`, [ANYA]);
    await root(`UPDATE public.employees SET lifecycle_status = 'exited', last_working_date = '2027-03-31' WHERE profile_id = $1`, [GONE]);
    const nums = async (from: string | null, to: string | null) => (await as(HR, 'SELECT public.get_people_intelligence_dashboard(NULL, NULL, $1::date, $2::date) AS d', [from, to]))[0].d;
    const june = await nums('2027-06-07', '2027-06-11');
    const now = june.overview.active_employees;
    expect(june.overview).toMatchObject({ exits: 0, total_workforce: now });
    expect(Number(june.overview.absenteeism_rate_pct)).toBeCloseTo((2 / (now * 5)) * 100, 0);
    expect(june.leave_utilisation).toEqual([{ leave_type: 'sick', days: 2, requests: 1 }]);
    const march = await nums('2027-03-01', '2027-03-31');
    expect(march.overview).toMatchObject({ exits: 1, total_workforce: now + 1 });
    expect(march.by_department.reduce((s: number, d: any) => s + d.headcount, 0)).toBe(now);
    expect((await nums(null, null)).overview.active_employees).toBe(now);
  });
});

describe('approvals tell people (074)', () => {
  let db: PGlite;
  const BOSS = id(8), WORKER = id(9);
  const inbox = async (who: string) => (await asUser(db, who, () => db.query<any>('SELECT title, subtitle, link_url FROM public.notifications WHERE user_id = $1 ORDER BY created_at, id', [who]))).rows;
  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[HR, 'Hema HR', 'hr'], [BOSS, 'Bina Boss', 'manager'], [WORKER, 'Wasim Worker', 'employee']]) await seedAuthUser(db, { id: i, email: `${i}@c.in`, name, role: role as any });
    await asService(db, () => db.query('UPDATE public.profiles SET manager_id = $1 WHERE id = $2', [BOSS, WORKER]));
  }, 120_000);
  afterAll(async () => { await db?.close(); });
  const ask = async (from: string, to: string) => (await asUser(db, WORKER, () => db.query<any>(`INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, reason) VALUES ($1, 'casual', $2, $3, 1, 'x') RETURNING id, workflow_instance_id AS wf`, [WORKER, from, to]))).rows[0];

  it('the manager hears about leave once, and the person hears the answer with the reason', async () => {
    const l = await ask('2027-02-08', '2027-02-09');
    const wf = (await asService(db, () => db.query<any>('SELECT workflow_instance_id AS wf FROM public.leave_requests WHERE id = $1', [l.id]))).rows[0].wf;
    expect(await inbox(BOSS)).toEqual([{ title: 'Casual leave to approve: Wasim Worker', subtitle: '8 Feb 2027 to 9 Feb 2027', link_url: '/approvals' }]);
    expect(await inbox(HR)).toEqual([]);
    await asUser(db, BOSS, () => db.query(`SELECT public.decide_workflow_step($1, 'rejected', 'Release week')`, [wf]));
    expect(await inbox(WORKER)).toEqual([{ title: 'Casual leave declined', subtitle: '8 Feb 2027 to 9 Feb 2027. Release week', link_url: '/leave' }]);
  });

  it('leave answered on the HR page tells the person too, and cancelling tells nobody', async () => {
    const l = await ask('2027-02-15', '2027-02-15');
    await asUser(db, HR, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [l.id]));
    expect((await inbox(WORKER)).map((n) => n.title)).toEqual(['Casual leave declined', 'Casual leave approved']);
    const c = await ask('2027-02-22', '2027-02-22');
    await asUser(db, WORKER, () => db.query(`UPDATE public.leave_requests SET status = 'cancelled' WHERE id = $1`, [c.id]));
    expect(await inbox(WORKER)).toHaveLength(2);
  });

  it('an expense goes from the manager to finance, and each hears at the right time', async () => {
    await asUser(db, WORKER, () => db.query(`INSERT INTO public.expense_claims (user_id, title, category, amount, submitted_at) VALUES ($1, 'Train to Pune', 'travel', 640, '2026-12-20')`, [WORKER]));
    const claim = (await asService(db, () => db.query<any>(`SELECT workflow_instance_id AS wf FROM public.expense_claims WHERE title = 'Train to Pune'`))).rows[0];
    expect((await inbox(BOSS)).filter((n) => n.title === 'Expense to approve: Wasim Worker')).toHaveLength(1);
    expect(await inbox(HR)).toEqual([]);
    const next = (await asUser(db, BOSS, () => db.query<any>(`SELECT public.decide_workflow_step($1, 'approved', NULL) AS s`, [claim.wf]))).rows[0].s;
    expect(next).toBe('pending');
    const second = (await asService(db, () => db.query<any>(`SELECT user_id FROM public.notifications WHERE title = 'Expense to approve: Wasim Worker' AND user_id <> $1`, [BOSS]))).rows;
    expect(second).toHaveLength(1);
    expect((await inbox(WORKER)).filter((n) => n.link_url === '/expenses')).toEqual([]);
  });
});
