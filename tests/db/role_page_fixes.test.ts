import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

/**
 * What each person may read, checked straight against the database (065).
 * ceo > mgr > lead > intern, and ceo > mgr2 > other. fin is finance, hr is HR, guest is an outside partner.
 */
const id = (n: number) => `33333333-3333-4333-8333-00000000000${n}`;
const U = { ceo: id(1), mgr: id(2), lead: id(3), intern: id(4), mgr2: id(5), other: id(6), hr: id(7), guest: id(8) };
const nameById = Object.fromEntries(Object.entries(U).map(([k, v]) => [v, k]));

describe('what each role can see (065)', () => {
  let db: PGlite;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];
  const owners = (who: string, table: string, col = 'user_id') =>
    asUser(db, who, async () => (await db.query<any>(`SELECT DISTINCT ${col} AS u FROM public.${table}`)).rows.map((r) => nameById[r.u]).filter(Boolean).sort().join(' '));
  const titles = (who: string) => asUser(db, who, async () => (await db.query<any>('SELECT title FROM public.performance_goals ORDER BY title')).rows.map((r) => r.title));

  beforeAll(async () => {
    db = await createAtlasTestDb();
    const add = (key: keyof typeof U, role: string, managerId?: string) => seedAuthUser(db, { id: U[key], email: `${key}@t.in`, name: key, role: role as any, managerId });
    await add('ceo', 'ceo');
    await add('mgr', 'manager', U.ceo);
    await add('lead', 'team_lead', U.mgr);
    await add('intern', 'intern', U.lead);
    await add('mgr2', 'manager', U.ceo);
    await add('other', 'employee', U.mgr2);
    await add('hr', 'hr', U.ceo);
    await add('guest', 'guest');
    await db.query(`UPDATE public.org_plugins SET enabled = TRUE`);
    for (const p of ['performance_okrs', 'employee_onboarding', 'atlas_learn']) {
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ('00000000-0000-4000-8000-000000000001', $1, TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [p]);
    }
    await asService(db, async () => {
      for (const u of [U.lead, U.intern, U.other]) {
        await db.query(`INSERT INTO public.attendance_logs (user_id, work_date, clock_in, clock_out, status, work_mode, hours_worked, location) VALUES ($1, '2026-12-01', '09:40', '18:40', 'completed', 'office', 9, 'Pune')`, [u]);
        await db.query(`INSERT INTO public.expense_claims (user_id, title, category, amount) VALUES ($1, 'Cab', 'Travel', 100)`, [u]);
        await db.query(`INSERT INTO public.performance_goals (owner_id, title, cycle, scope, goal_level) VALUES ($1, $2, 'Q3 FY27', 'Personal', 'individual')`, [u, `own ${nameById[u]}`]);
      }
      await db.query(`INSERT INTO public.performance_goals (owner_id, title, cycle, scope, goal_level) VALUES ($1, 'shared', 'Q3 FY27', 'Company', 'organisation')`, [U.ceo]);
      await db.query(`INSERT INTO public.it_assets (tag, name, category, assigned_to, serial, status, warranty_end) VALUES ('T1', 'Laptop', 'Laptop', $1, 'S1', 'assigned', '2028-01-01'), ('T2', 'Laptop', 'Laptop', $2, 'S2', 'assigned', '2028-01-01')`, [U.intern, U.other]);
      await db.exec('SET session_replication_role = replica');
      await db.query(`INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, reason, status) VALUES ($1, 'sick', '2026-12-10', '2026-12-10', 1, 'fever', 'approved'), ($2, 'casual', '2026-12-11', '2026-12-11', 1, 'x', 'pending')`, [U.other, U.other]);
      await db.exec('SET session_replication_role = origin');
    });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it.each(['attendance_logs', 'expense_claims'])('%s: own, reporting line, HR and CEO', async (table) => {
    expect(await owners(U.intern, table)).toBe('intern');
    expect(await owners(U.lead, table)).toBe('intern lead');
    expect(await owners(U.mgr, table)).toBe('intern lead');
    expect(await owners(U.mgr2, table)).toBe('other');
    expect(await owners(U.hr, table)).toBe('intern lead other');
    expect(await owners(U.ceo, table)).toBe('intern lead other');
    expect(await owners(U.guest, table)).toBe('');
  });

  it('goals: shared ones for all staff, personal ones only up the line', async () => {
    expect(await titles(U.intern)).toEqual(['own intern', 'shared']);
    expect(await titles(U.mgr)).toEqual(['own intern', 'own lead', 'shared']);
    expect(await titles(U.other)).toEqual(['own other', 'shared']);
    expect((await titles(U.hr)).length).toBe(4);
    expect(await titles(U.guest)).toEqual([]);
  });

  it('interns set personal goals only, and cannot turn one into a company goal', async () => {
    const add = (who: string, level: string) => asUser(db, who, () => one(`INSERT INTO public.performance_goals (owner_id, title, cycle, scope, goal_level) VALUES ($1, 'new', 'Q3 FY27', 'x', $2) RETURNING id`, [who, level]));
    await expect(add(U.intern, 'organisation')).rejects.toThrow(/row-level security/);
    await expect(add(U.lead, 'organisation')).rejects.toThrow(/row-level security/);
    await add(U.lead, 'team');
    await add(U.mgr, 'organisation');
    const g = await add(U.intern, 'individual');
    await expect(asUser(db, U.intern, () => db.query(`UPDATE public.performance_goals SET goal_level = 'organisation' WHERE id = $1`, [g.id]))).rejects.toThrow(/managers and HR/);
    await asUser(db, U.intern, () => db.query(`UPDATE public.performance_goals SET progress = 40 WHERE id = $1`, [g.id]));
    expect((await one('SELECT progress FROM public.performance_goals WHERE id = $1', [g.id])).progress).toBe(40);
  });

  it('the OKR dashboard follows the same limits', async () => {
    const seen = async (who: string) => (await asUser(db, who, () => one('SELECT public.get_perf_okrs_dashboard() AS d'))).d.goals.filter((g: any) => g.goal_level === 'individual').map((g: any) => nameById[g.owner_id]);
    expect([...new Set(await seen(U.intern))]).toEqual(['intern']);
    expect(await seen(U.mgr)).toContain('intern');
    expect(await seen(U.mgr)).not.toContain('other');
    expect(await seen(U.ceo)).toContain('other');
  });

  it('devices: mine, or all of them for HR', async () => {
    expect(await owners(U.intern, 'it_assets', 'assigned_to')).toBe('intern');
    expect(await owners(U.mgr, 'it_assets', 'assigned_to')).toBe('');
    expect(await owners(U.hr, 'it_assets', 'assigned_to')).toBe('intern other');
  });

  it('who is in shows names and places to staff only, never times', async () => {
    const rows = await asUser(db, U.intern, async () => (await db.query<any>(`SELECT * FROM public.who_is_in('2026-12-01')`)).rows);
    expect(rows.length).toBe(3);
    expect(Object.keys(rows[0]).sort()).toEqual(['on_shift', 'user_id', 'work_mode']);
    expect(await asUser(db, U.guest, async () => (await db.query(`SELECT * FROM public.who_is_in('2026-12-01')`)).rows)).toEqual([]);
  });

  it('lateness comes from the shift and people cannot edit their own hours', async () => {
    const ins = (day: string, at: string, out: string, h: number) => asService(db, () => one(`INSERT INTO public.attendance_logs (user_id, work_date, clock_in, clock_out, status, work_mode, hours_worked, location) VALUES ($1, $2, $3, $4, 'completed', 'office', $5, 'Pune') RETURNING id, attendance_status, late_minutes`, [U.intern, day, at, out, h]));
    expect(await ins('2026-12-02', '09:44', '18:40', 9)).toMatchObject({ attendance_status: 'present', late_minutes: 0 });
    expect(await ins('2026-12-03', '10:05', '19:00', 9)).toMatchObject({ attendance_status: 'late', late_minutes: 20 });
    const half = await ins('2026-12-04', '09:30', '12:30', 3);
    expect(half.attendance_status).toBe('half_day');
    await asUser(db, U.intern, () => db.query(`UPDATE public.attendance_logs SET hours_worked = 9, attendance_status = 'present' WHERE id = $1`, [half.id]));
    expect(await one('SELECT hours_worked::float AS h, attendance_status AS s FROM public.attendance_logs WHERE id = $1', [half.id])).toEqual({ h: 3, s: 'half_day' });
    expect((await asUser(db, U.intern, () => one('SELECT code, grace_minutes FROM public.my_shift()')))).toEqual({ code: 'GEN', grace_minutes: 15 });
  });

  it('clocking out of a day without an exact clock-in moment still counts the hours', async () => {
    const r = await asService(db, () => one(`INSERT INTO public.attendance_logs (user_id, work_date, clock_in, status, work_mode, hours_worked, location)
      VALUES ($1, (NOW() AT TIME ZONE 'Asia/Kolkata')::date, to_char((NOW() - INTERVAL '6 hours') AT TIME ZONE 'Asia/Kolkata', 'HH24:MI'), 'clocked_in', 'office', 0, 'Pune') RETURNING id`, [U.other]));
    await asUser(db, U.other, () => db.query(`UPDATE public.attendance_logs SET clock_out = 'x', status = 'completed' WHERE id = $1`, [r.id]));
    const done = await one('SELECT hours_worked::float AS h, attendance_status AS s FROM public.attendance_logs WHERE id = $1', [r.id]);
    expect(done.h).toBe(6);
    expect(done.s).not.toBe('half_day');
  });

  it('the leave calendar hides the kind of leave and unanswered requests from colleagues', async () => {
    const cal = (who: string) => asUser(db, who, async () => (await db.query<any>(`SELECT leave_type_code AS t, status AS s FROM public.get_team_leave_calendar('2026-12-01', '2026-12-31')`)).rows);
    expect(await cal(U.intern)).toEqual([{ t: 'leave', s: 'approved' }]);
    expect((await cal(U.mgr2)).map((r) => r.t)).toEqual(['sick', 'casual']);
    expect(await cal(U.guest)).toEqual([]);
  });

  it('guests read no staff tables and see only the people they work with', async () => {
    for (const t of ['company_documents', 'channels', 'knowledge_documents', 'expense_categories', 'shifts', 'announcements', 'partners']) {
      expect((await asUser(db, U.guest, () => one(`SELECT count(*)::int AS n FROM public.${t}`))).n, t).toBe(0);
    }
    const people = () => asUser(db, U.guest, async () => (await db.query<any>('SELECT name FROM public.profiles ORDER BY name')).rows.map((r) => r.name));
    expect(await people()).toEqual(['guest']);
    await asService(db, async () => {
      const p = await one(`INSERT INTO public.projects (name, description, deadline, owner_id) VALUES ('Joint', 'x', '2027-01-31', $1) RETURNING id`, [U.mgr]);
      await db.query(`INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)`, [p.id, U.guest]);
    });
    expect(await people()).toEqual(['guest', 'mgr']);
  });

  it('people on a project see the whole team and who holds its tasks; people outside see nothing (066)', async () => {
    let project = '';
    await asService(db, async () => {
      project = (await one(`INSERT INTO public.projects (name, description, deadline, owner_id) VALUES ('Shared work', '', '2027-01-31', $1) RETURNING id`, [U.mgr])).id;
      for (const u of [U.intern, U.guest]) await db.query('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)', [project, u]);
      await db.query(`INSERT INTO public.tasks (project_id, assignee_id, title, status, due_date) VALUES ($1, $2, 'Held by someone else', 'todo', '2027-01-10')`, [project, U.other]);
    });
    const team = (who: string) => asUser(db, who, async () => (await db.query<any>('SELECT user_id AS u FROM public.project_members WHERE project_id = $1', [project])).rows.map((r) => nameById[r.u]).sort());
    expect(await team(U.guest)).toEqual(['guest', 'intern']);
    expect(await team(U.intern)).toEqual(['guest', 'intern']);
    expect(await team(U.other)).toEqual([]);
    const names = await asUser(db, U.guest, async () => (await db.query<any>('SELECT name FROM public.profiles')).rows.map((r) => r.name));
    expect(names).toContain('other');
    expect(names).not.toContain('hr');
    expect((await asUser(db, U.guest, () => one('SELECT count(*)::int AS n FROM public.projects WHERE id <> $1 AND owner_id <> $2', [project, U.mgr]))).n).toBe(0);
  });

  it('changes to a project are recorded by the database, and only the CEO and admins can read them (067)', async () => {
    const project = (await asService(db, () => one(`SELECT id FROM public.projects WHERE name = 'Shared work'`))).id;
    await asUser(db, U.mgr, async () => {
      const t = await one(`INSERT INTO public.tasks (project_id, assignee_id, title, status, due_date) VALUES ($1, $2, 'Write notes', 'todo', '2027-01-10') RETURNING id`, [project, U.intern]);
      await db.query(`UPDATE public.tasks SET status = 'completed' WHERE id = $1`, [t.id]);
      await db.query(`UPDATE public.tasks SET title = 'Write the notes' WHERE id = $1`, [t.id]);
      await db.query(`DELETE FROM public.tasks WHERE id = $1`, [t.id]);
      await db.query(`DELETE FROM public.project_members WHERE project_id = $1 AND user_id = $2`, [project, U.guest]);
    });
    const read = (who: string) => asUser(db, who, async () => (await db.query<any>(`SELECT action, details, actor_id FROM public.audit_logs WHERE entity_type = 'project' AND entity_id = $1`, [project])).rows);
    const log = await read(U.ceo);
    expect(log.map((r) => r.action).sort()).toEqual(['MEMBER_REMOVED', 'TASK_ADDED', 'TASK_EDITED', 'TASK_REMOVED', 'TASK_STATUS']);
    expect(log.every((r) => r.actor_id === U.mgr)).toBe(true);
    expect(log.find((r) => r.action === 'TASK_STATUS').details).toMatchObject({ title: 'Write notes', status: 'completed', person: 'intern' });
    expect(await read(U.intern)).toEqual([]);
    expect(await read(U.mgr)).toEqual([]);
  });

  it('a guest reads the tasks of their project but changes only their own (067)', async () => {
    const ids = await asService(db, async () => {
      const p = (await one(`SELECT id FROM public.projects WHERE name = 'Shared work'`)).id;
      await db.query('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [p, U.guest]);
      const add = async (who: string) => (await one(`INSERT INTO public.tasks (project_id, assignee_id, title, status, due_date) VALUES ($1, $2, 'T', 'todo', '2027-01-10') RETURNING id`, [p, who])).id;
      return { p, theirs: await add(U.guest), staff: await add(U.other) };
    });
    const change = (id: string) => asUser(db, U.guest, async () => (await db.query(`UPDATE public.tasks SET status = 'completed' WHERE id = $1 RETURNING id`, [id])).rows.length);
    expect(await change(ids.staff)).toBe(0);
    expect(await change(ids.theirs)).toBe(1);
    await expect(asUser(db, U.guest, () => db.query(`INSERT INTO public.tasks (project_id, title, status, due_date) VALUES ($1, 'Mine', 'todo', '2027-01-10')`, [ids.p]))).rejects.toThrow();
  });

  it('payroll insight gives managers team expenses but no pay figures', async () => {
    await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ('00000000-0000-4000-8000-000000000001', 'payroll_expense_intel', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`);
    await db.query(`UPDATE public.profiles SET department_id = (SELECT id FROM public.departments LIMIT 1) WHERE id = $1`, [U.mgr]);
    const def = (await one(`SELECT pg_get_functiondef('public.get_payroll_expense_intel_v2(int, uuid, uuid)'::regprocedure) AS d`)).d;
    expect(def.match(/WHERE v_is_full AND pri\.organisation_id/g)?.length).toBe(2);
    const seen = (await asUser(db, U.mgr, () => one('SELECT public.get_payroll_expense_intel_v2() AS d'))).d;
    expect([seen.access_scope, seen.by_department, seen.by_branch, seen.runs]).toEqual(['department', [], [], []]);
  });

  it('joining progress is limited to the people you look after', async () => {
    await asService(db, async () => {
      for (const u of [U.intern, U.other]) {
        const o = await one(`INSERT INTO public.hr_onboarding (user_id, start_date, status) VALUES ($1, '2026-12-01', 'in_progress') RETURNING id`, [u]);
        await db.query(`INSERT INTO public.hr_onboarding_items (onboarding_id, title, completed) VALUES ($1, 'Laptop', FALSE)`, [o.id]);
      }
    });
    const total = async (who: string) => { const d = (await asUser(db, who, () => one('SELECT public.get_onboarding_dashboard() AS d'))).d; return [d.kpis.total, d.journeys.length]; };
    expect(await total(U.intern)).toEqual([1, 1]);
    expect(await total(U.lead)).toEqual([1, 1]);
    expect(await total(U.hr)).toEqual([2, 2]);
    expect((await asUser(db, U.lead, () => one('SELECT count(*)::int AS n FROM public.hr_onboarding_items'))).n).toBe(1);
    expect((await asUser(db, U.other, () => one('SELECT count(*)::int AS n FROM public.hr_onboarding_items'))).n).toBe(1);
  });
});
