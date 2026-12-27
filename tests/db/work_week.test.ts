import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

/** The company's working days (068). All dates are built from this month so the test never goes stale. */
const HR = '44444444-4444-4444-8444-000000000001';
const EMP = '44444444-4444-4444-8444-000000000002';
const ORG = '00000000-0000-4000-8000-000000000001';

describe('working days of the week (068)', () => {
  let db: PGlite;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];
  const count = async (from: string, to: string) => Number((await one('SELECT public.calculate_leave_working_days($1, $2, $3) AS n', [EMP, from, to])).n);
  const setWeek = (who: string, off: number[], from: string, some = {}) => asUser(db, who, () => db.query('SELECT public.set_work_week($1::smallint[], $2::date, $3::jsonb)', [off, from, JSON.stringify(some)]));
  const leave = async (from: string, to: string) => (await asUser(db, EMP, () => one(`INSERT INTO public.leave_requests (user_id, leave_type, start_date, end_date, total_days, reason) VALUES ($1, 'annual', $2, $3, 7, 'trip') RETURNING id, working_days_count::float AS n`, [EMP, from, to])));
  let mon = '', sun = '', nextMon = '', nextSun = '';

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: HR, email: 'hr@t.in', name: 'hr', role: 'hr' as any });
    await seedAuthUser(db, { id: EMP, email: 'emp@t.in', name: 'emp', role: 'employee' as any, managerId: HR });
    await db.query('DELETE FROM public.holidays');
    // Two full weeks in the month after next.
    ({ mon, sun, next_mon: nextMon, next_sun: nextSun } = await one(`SELECT d::text AS mon, (d + 6)::text AS sun, (d + 7)::text AS next_mon, (d + 13)::text AS next_sun FROM (SELECT date_trunc('week', CURRENT_DATE + 60)::date AS d) x`));
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('starts as Monday to Friday', async () => {
    expect(await count(mon, sun)).toBe(5);
    expect((await asUser(db, EMP, () => db.query<any>('SELECT * FROM public.my_work_week()'))).rows.map((r) => r.weekly_off_days)).toEqual([[0, 6]]);
  });

  it('only HR and admins can change it, and at least one day must be worked', async () => {
    await expect(setWeek(EMP, [0], nextMon)).rejects.toThrow(/Only HR/);
    await expect(setWeek(HR, [0, 1, 2, 3, 4, 5, 6], nextMon)).rejects.toThrow(/at least one working day/);
    await expect(setWeek(HR, [0], '2020-01-01')).rejects.toThrow(/month that is over/);
    await expect(asUser(db, EMP, () => db.query(`INSERT INTO public.work_weeks (organisation_id, effective_from, weekly_off_days) VALUES ($1, '2020-01-01', '{0}')`, [ORG]))).rejects.toThrow();
  });

  it('Saturday counts only from the start date, for waiting leave too, and approved leave keeps its days', async () => {
    const waiting = await leave(nextMon, nextSun);
    const approved = await leave(mon, nextSun);
    expect([waiting.n, approved.n]).toEqual([5, 10]);
    await asUser(db, HR, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [approved.id]));

    await setWeek(HR, [0], nextMon);
    expect(await count(mon, sun)).toBe(5);
    expect(await count(nextMon, nextSun)).toBe(6);
    const days = async (id: string) => Number((await asService(db, () => one('SELECT working_days_count AS n FROM public.leave_requests WHERE id = $1', [id]))).n);
    expect(await days(waiting.id)).toBe(6);
    expect(await days(approved.id)).toBe(10);
    expect((await one('SELECT working_days_per_week AS n FROM public.org_settings WHERE organisation_id = $1', [ORG])).n).toBe(6);

    await asUser(db, HR, () => db.query(`UPDATE public.leave_requests SET status = 'approved' WHERE id = $1`, [waiting.id]));
    expect(Number((await asService(db, () => one(`SELECT used_days AS n FROM public.leave_balances WHERE user_id = $1 AND leave_type = 'annual'`, [EMP]))).n)).toBe(16);
  });

  it('changing it back replaces the later plan', async () => {
    await setWeek(HR, [0, 6], mon);
    expect(await count(mon, nextSun)).toBe(10);
    expect((await db.query('SELECT 1 FROM public.work_weeks')).rows.length).toBe(2);
  });

  it('a day can be off only in the chosen weeks of the month (069)', async () => {
    const { first } = await one(`SELECT date_trunc('month', CURRENT_DATE + 60)::date::text AS first`);
    const saturdays = (await db.query<any>(`SELECT d::date::text AS d, CEIL(EXTRACT(DAY FROM d) / 7.0)::int AS nth FROM generate_series($1::date, $1::date + INTERVAL '3 months', '1 day') d WHERE EXTRACT(DOW FROM d) = 6`, [first])).rows;
    await setWeek(HR, [0], first, { 6: [2, 4] });
    for (const s of saturdays) expect([s.nth, await count(s.d, s.d)]).toEqual([s.nth, s.nth === 2 || s.nth === 4 ? 0 : 1]);
    expect((await asUser(db, EMP, () => db.query<any>('SELECT * FROM public.my_work_week()'))).rows.pop().some_weeks_off).toEqual({ 6: [2, 4] });

    await setWeek(HR, [0], first, { 6: [1, 3, 5], 5: [] });
    for (const s of saturdays) expect([s.nth, await count(s.d, s.d)]).toEqual([s.nth, s.nth % 2 ? 0 : 1]);
  });

  it('wrong weeks are refused, and every week means off', async () => {
    await expect(setWeek(HR, [0], mon, { 6: [6] })).rejects.toThrow(/1st to the 5th/);
    await expect(setWeek(HR, [0], mon, { 9: [1] })).rejects.toThrow(/day of the week/);
    await setWeek(HR, [0], mon, { 6: [1, 2, 3, 4, 5] });
    expect((await db.query<any>('SELECT weekly_off_days, some_weeks_off FROM public.work_weeks ORDER BY effective_from DESC LIMIT 1')).rows[0]).toEqual({ weekly_off_days: [0, 6], some_weeks_off: {} });
  });
});
