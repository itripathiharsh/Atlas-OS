import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `83838383-8383-4838-8383-0000000000${String(n).padStart(2, '0')}`;
const U = { ceo: id(1), mgr: id(2), emp: id(3), other: id(4), boss2: id(5) };
const sum = (rows: any[], key: string) => rows.reduce((a, r) => a + Number(r[key]), 0);

describe('insights week by week (083)', () => {
  let db: PGlite;
  let mine = '', theirs = '';
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const read = async (who: string, weeks = 4) => (await as(who, 'SELECT public.get_work_insights($1) AS r', [weeks]))[0].r;

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [k, role, boss] of [['ceo', 'ceo'], ['mgr', 'manager'], ['boss2', 'manager'], ['emp', 'employee', U.mgr], ['other', 'employee', U.boss2]] as Array<[keyof typeof U, string, string?]>) await seedAuthUser(db, { id: U[k], email: `${k}@t83.in`, name: k, role, managerId: boss } as any);
    const project = async (name: string, owner: string) => (await root(`INSERT INTO public.projects (name, description, deadline, owner_id) VALUES ($1, '', '2030-01-31', $2) RETURNING id`, [name, owner]))[0].id;
    mine = await project('Mine', U.mgr); theirs = await project('Theirs', U.boss2);
    // Mine: one finished in time, one finished late, one open. Theirs: one finished. One is too old to count.
    const add = (p: string, status: string, due: number, done: number) => root(`INSERT INTO public.tasks (project_id, title, status, due_date, created_at, updated_at) VALUES ($1, 'T', $2::task_status, NOW() + make_interval(days => $3), NOW() - INTERVAL '10 days', NOW() - make_interval(days => $4))`, [p, status, due, done]);
    await add(mine, 'completed', 0, 2); await add(mine, 'completed', -9, 2); await add(mine, 'todo', 3, 1); await add(theirs, 'completed', 0, 2);
    await root(`INSERT INTO public.tasks (project_id, title, status, due_date, created_at, updated_at) VALUES ($1, 'Old', 'completed', NOW() - INTERVAL '2 years', NOW() - INTERVAL '2 years', NOW() - INTERVAL '2 years')`, [mine]);
    // Three days ago can be a holiday (25 December), when nobody is late. This test is about counting, so there are none.
    await root('DELETE FROM public.holidays');
    // The database itself decides who is late, from the time they came in.
    for (const [who, mode, came, h] of [[U.emp, 'office', '12:30', 8], [U.mgr, 'remote', '09:00', 9], [U.other, 'office', '09:00', 7]]) await root(`INSERT INTO public.attendance_logs (user_id, work_date, clock_in, clock_out, work_mode, hours_worked, status) VALUES ($1, CURRENT_DATE - 3, $3, '18:00', $2, $4, 'completed')`, [who, mode, came, h]);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('a manager counts only their own projects and people, the CEO everything', async () => {
    const m = await read(U.mgr);
    expect([sum(m.added, 'tasks'), sum(m.finished, 'tasks'), sum(m.finished, 'on_time'), sum(m.finished, 'with_date')]).toEqual([3, 2, 1, 2]);
    expect([sum(m.attendance, 'days'), sum(m.attendance, 'late'), sum(m.attendance, 'hours')]).toEqual([2, 1, 17]);
    const c = await read(U.ceo);
    expect([sum(c.finished, 'tasks'), sum(c.attendance, 'days'), sum(c.attendance, 'hour_days')]).toEqual([3, 3, 3]);
    const e = await read(U.emp);
    expect([sum(e.added, 'tasks'), sum(e.attendance, 'days')]).toEqual([0, 1]);
    for (const row of c.finished) expect(new Date(`${row.week}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it('writes the finish date itself, keeps it on later edits and clears it when reopened', async () => {
    const [t] = await as(U.mgr, `INSERT INTO public.tasks (project_id, title, status, due_date, completed_at) VALUES ($1, 'New', 'todo', NOW(), '2020-01-01') RETURNING id, completed_at`, [mine]);
    expect(t.completed_at).toBeNull();
    const set = async (sql: string) => (await as(U.mgr, `UPDATE public.tasks SET ${sql} WHERE id = $1 RETURNING completed_at`, [t.id]))[0].completed_at;
    const done = await set(`status = 'completed', completed_at = '2020-01-01'`);
    expect(Date.now() - new Date(done).getTime()).toBeLessThan(120_000);
    expect(await set(`title = 'Renamed', completed_at = '2020-01-01'`)).toEqual(done);
    expect(await set(`status = 'in_progress'`)).toBeNull();
    const [made] = await as(U.mgr, `INSERT INTO public.tasks (project_id, title, status, due_date, completed_at) VALUES ($1, 'Made done', 'completed', NOW(), '2020-01-01') RETURNING completed_at`, [mine]);
    expect(new Date(made.completed_at).getFullYear()).toBeGreaterThan(2020);
  });
});
