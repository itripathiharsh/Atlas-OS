import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `86868686-8686-4868-8868-0000000000${String(n).padStart(2, '0')}`;
const U = { hr: id(1), mgr: id(2), emp: id(3), hm: id(4), admin: id(5), guest: id(6), lead: id(7), ceo: id(8) };
const ORG = '00000000-0000-4000-8000-000000000001';

describe('Hirewise runs the hiring (086)', () => {
  let db: PGlite;
  let job = '', asha = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const told = async (who: string) => (await root(`SELECT title FROM public.notifications WHERE user_id = $1 AND type = 'hiring' ORDER BY created_at, title`, [who])).map((n) => n.title);
  const state = async (who: string) => (await as(who, 'SELECT public.hirewise_state() AS s'))[0].s;
  const start = async (every = 0) => (await root('SELECT public.hirewise_start_sync($1, $2) AS s', [ORG, every]))[0].s;
  const finish = (sent: object, got: object) => root('SELECT public.hirewise_finish_sync($1, $2, $3)', [ORG, JSON.stringify(sent), JSON.stringify({ linked: { jobs: {}, candidates: {} }, jobs: [], candidates: [], deleted: [], careers_url: 'https://h.in/c/x', interviews_ahead: 2, offers_waiting: 1, ...got })]);
  const sync = async (got: object) => { const sent = await start(); await finish(sent, got); return sent; };
  const J = { id: 'hw-job', title: 'Designer', department: 'Design', location: 'Pune · Remote', type: 'Full-time', description: 'Draw', pay_range: '₹18–26 LPA', open: true, hiring_manager_email: 'hm@t86.in' };
  const C = (over: object) => ({ id: 'hw-1', job_id: 'hw-job', job_title: 'Designer', name: 'Asha Nair', email: 'asha@x.in', stage: 'applied', score: 0, applied_at: '2026-12-20T06:00:00Z', referrer_email: 'emp@t86.in', joining_date: null, ...over });

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [k, role] of [['hr', 'hr'], ['mgr', 'manager'], ['emp', 'employee'], ['hm', 'employee'], ['admin', 'admin'], ['guest', 'guest'], ['lead', 'team_lead'], ['ceo', 'ceo']] as Array<[keyof typeof U, string]>) await seedAuthUser(db, { id: U[k], email: `${k}@t86.in`, name: k, role } as any);
    for (const p of ['hirewise', 'employee_onboarding']) await as(U.admin, 'SELECT public.set_addon_enabled($1, TRUE)', [p]);
    job = (await as(U.hr, `INSERT INTO public.job_openings (title, department, location, type, pay_range, hiring_manager_id) VALUES ('Designer', 'Design', 'Pune · Remote (India)', 'Full-time', '₹18–26 LPA', $1) RETURNING id`, [U.hm]))[0].id;
    asha = (await as(U.emp, `SELECT public.refer_candidate($1, 'Asha Nair', 'asha@x.in', 'Great') AS id`, [job]))[0].id;
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('before it is connected nothing is sent, and HR still works in Atlas', async () => {
    expect(await start()).toBeNull();
    expect(await state(U.admin)).toMatchObject({ connected: false, can_connect: true, can_open: false });
    expect(await state(U.hr)).toMatchObject({ can_connect: false });
    expect(await as(U.hr, `UPDATE public.job_openings SET title = title WHERE id = $1 RETURNING id`, [job])).toHaveLength(1);
  });

  it('only the server can connect or sync, and nobody can read the key', async () => {
    for (const sql of [`SELECT public.hirewise_start_sync('${ORG}', 0)`, `SELECT public.hirewise_connection('${ORG}')`, `SELECT public.hirewise_disconnect('${ORG}')`, `SELECT public.hirewise_caller('${U.hr}')`, `SELECT public.hirewise_finish_sync('${ORG}', '{}', '{}')`]) {
      await expect(as(U.admin, sql)).rejects.toThrow(/permission denied/);
    }
    await root(`SELECT public.hirewise_save_connection($1, $2, 'https://h.in', 'ws-1', 'v1.secret', 'https://h.in/c/x')`, [ORG, U.admin]);
    await expect(as(U.admin, 'SELECT * FROM public.extension_secrets')).rejects.toThrow(/permission denied/);
    expect(JSON.stringify(await state(U.admin))).not.toContain('secret');
  });

  it('sends staff with the right role, jobs and candidates, one sync at a time', async () => {
    const sent = await start();
    const role = Object.fromEntries(sent.people.map((p: any) => [p.email.split('@')[0], p.role]));
    expect(role).toEqual({ admin: 'admin', ceo: 'admin', hr: 'recruiter', mgr: 'hiring_manager', lead: 'hiring_manager', hm: 'hiring_manager', emp: 'employee' }); // no guest
    expect(sent.jobs).toMatchObject([{ ref: job, title: 'Designer', hiring_manager_email: 'hm@t86.in', hired: 0 }]);
    expect(sent.candidates).toMatchObject([{ ref: asha, job_ref: job, stage: 'applied', note: 'Great', referrer_email: 'emp@t86.in', works_here: false }]);
    expect(await start()).toBeNull(); // already running
    await finish(sent, { linked: { jobs: { [job]: 'hw-job' }, candidates: { [asha]: 'hw-1' } }, jobs: [J], candidates: [C({})] });
    expect(await start(60)).toBeNull(); // just done, and nothing is waiting
    expect(await root('SELECT hirewise_id, location, applicants_count FROM public.job_openings WHERE id = $1', [job])).toEqual([{ hirewise_id: 'hw-job', location: 'Pune · Remote', applicants_count: 1 }]);
    expect(await state(U.hr)).toMatchObject({ connected: true, can_open: true, careers_url: 'https://h.in/c/x', interviews_ahead: 2, offers_waiting: 1 });
    expect(await state(U.hm)).toMatchObject({ can_open: true, interviews_ahead: null });
    expect(await state(U.ceo)).toMatchObject({ can_open: true, all_jobs: true, can_connect: false, offers_waiting: 1 });
    for (const who of [U.mgr, U.emp]) expect(await state(who)).toMatchObject({ connected: true, can_open: false });
    expect(await state(U.guest)).toMatchObject({ connected: false });
    // The server asks this before it hands out a sign-in link, so it must say the same.
    for (const who of Object.values(U)) {
      const [{ c }] = await root('SELECT public.hirewise_caller($1) AS c', [who]);
      expect([c.staff && c.can_open, c.admin]).toEqual([(await state(who)).can_open, who === U.admin]);
    }
  });

  it('nobody changes jobs or candidates in Atlas any more', async () => {
    for (const who of [U.hr, U.admin, U.hm]) {
      expect(await as(who, `UPDATE public.candidates SET stage = 'screening' RETURNING id`)).toEqual([]);
      expect(await as(who, `UPDATE public.job_openings SET title = 'x' RETURNING id`)).toEqual([]);
      expect(await as(who, 'DELETE FROM public.candidates RETURNING id')).toEqual([]);
      await expect(as(who, `INSERT INTO public.candidates (name, email, role_title, job_id) VALUES ('B', 'b@x.in', 'D', $1)`, [job])).rejects.toThrow(/row-level security/);
    }
    expect(await as(U.hr, 'SELECT name FROM public.candidates')).toEqual([{ name: 'Asha Nair' }]);
  });

  it('a step in Hirewise shows in Atlas and the referrer is told, once', async () => {
    await sync({ jobs: [J], candidates: [C({ stage: 'technical', score: 88 })] });
    await sync({ jobs: [J], candidates: [C({ stage: 'technical', score: 88 })] });
    await sync({ jobs: [J], candidates: [C({ stage: null, score: 88 })] }); // on hold: the last step stays
    expect(await as(U.emp, 'SELECT name, stage FROM public.my_referrals_and_applications()')).toEqual([{ name: 'Asha Nair', stage: 'technical' }]);
    expect((await told(U.emp)).filter((t) => t.includes('Asha'))).toEqual(['Asha Nair is shortlisted']);
  });

  it('someone who changes their mind during a sync is not overwritten', async () => {
    const mine = (await as(U.lead, 'SELECT public.apply_for_job($1, NULL) AS id', [job]))[0].id;
    const sent = await start(60); // something is waiting, so it does not hold back
    expect(sent.candidates).toMatchObject([{ ref: mine, works_here: true }]);
    await as(U.lead, 'SELECT public.withdraw_my_application($1)', [mine]);
    const L = C({ id: 'hw-2', name: 'lead', email: 'lead@t86.in', referrer_email: null });
    await finish(sent, { linked: { jobs: {}, candidates: { [mine]: 'hw-2' } }, jobs: [J], candidates: [L] });
    expect(await root('SELECT stage, hirewise_pending FROM public.candidates WHERE id = $1', [mine])).toEqual([{ stage: 'withdrawn', hirewise_pending: true }]);
    const next = await sync({ linked: { jobs: {}, candidates: { [mine]: 'hw-2' } }, jobs: [J], candidates: [{ ...L, stage: 'withdrawn' }] });
    expect(next.candidates).toMatchObject([{ stage: 'withdrawn' }]);
    expect(await start(60)).toBeNull();
    // Applying again starts a new application; the old one does not come back.
    const again = (await as(U.lead, 'SELECT public.apply_for_job($1, NULL) AS id', [job]))[0].id;
    await sync({ linked: { jobs: {}, candidates: { [again]: 'hw-3' } }, jobs: [J], candidates: [{ ...L, stage: 'withdrawn' }, { ...L, id: 'hw-3', stage: 'screening' }] });
    expect(await root(`SELECT stage, hirewise_id FROM public.candidates WHERE applicant_id = $1`, [U.lead])).toEqual([{ stage: 'screening', hirewise_id: 'hw-3' }]);
    // HR and the CEO see that a colleague applied. Other managers do not.
    for (const who of [U.hr, U.ceo]) expect(await as(who, 'SELECT name FROM public.candidates')).toHaveLength(2);
    expect((await as(U.mgr, 'SELECT name FROM public.candidates')).map((c) => c.name)).toEqual(['Asha Nair']);
  });

  it('people and jobs that start in Hirewise appear, and a yes reaches HR', async () => {
    const New = { ...J, id: 'hw-new', title: 'Writer', hiring_manager_email: 'nobody@else.in' };
    const Draft = { ...J, id: 'hw-draft', title: 'Secret plan', open: false };
    const bo = C({ id: 'hw-9', job_id: 'hw-new', job_title: 'Writer', name: 'Bo Das', email: 'bo@x.in', referrer_email: null, stage: 'offer' });
    const rest = [C({ stage: 'technical', score: 88 })];
    await sync({ jobs: [J, New, Draft], candidates: [...rest, bo] });
    expect((await as(U.emp, 'SELECT title FROM public.job_openings ORDER BY title')).map((j) => j.title)).toEqual(['Designer', 'Writer']);
    await sync({ jobs: [J, New], candidates: [...rest, { ...bo, stage: 'hired', joining_date: '2027-01-18' }] });
    expect(await root(`SELECT stage, joining_date::text AS d, hirewise_pending FROM public.candidates WHERE email = 'bo@x.in'`)).toEqual([{ stage: 'hired', d: '2027-01-18', hirewise_pending: false }]);
    expect(await told(U.hr)).toContain('Bo Das said yes to the offer');
    // Missing from the answer changes nothing. Deleted there means deleted here.
    await sync({ jobs: [J, New], candidates: rest });
    expect(await root(`SELECT 1 FROM public.candidates WHERE email = 'bo@x.in'`)).toHaveLength(1);
    await sync({ jobs: [J, { ...New, open: false }], candidates: rest, deleted: ['hw-9'] });
    expect(await root(`SELECT 1 FROM public.candidates WHERE email = 'bo@x.in'`)).toEqual([]);
    expect(await root(`SELECT status FROM public.job_openings WHERE title = 'Writer'`)).toEqual([{ status: 'closed' }]);
  });

  it('a failed sync says so to HR only and can start again', async () => {
    await start();
    await root(`SELECT public.hirewise_sync_failed($1, 'Hirewise is not answering')`, [ORG]);
    expect((await state(U.hr)).sync_error).toBe('Hirewise is not answering');
    expect((await state(U.emp)).sync_error).toBeNull();
    expect(await start()).not.toBeNull();
    await root(`SELECT public.hirewise_sync_failed($1, 'x')`, [ORG]);
    // A new workspace gets everything again.
    await root(`SELECT public.hirewise_save_connection($1, $2, 'https://h.in', 'ws-2', 'v1.b', NULL)`, [ORG, U.admin]);
    const all = await start();
    expect([all.jobs.length, all.candidates.length]).toEqual([2, 2]);
    await root('SELECT public.hirewise_disconnect($1)', [ORG]);
    expect(await state(U.hr)).toMatchObject({ connected: false });
    expect(await as(U.hr, `UPDATE public.job_openings SET title = title WHERE id = $1 RETURNING id`, [job])).toHaveLength(1);
  });
});
