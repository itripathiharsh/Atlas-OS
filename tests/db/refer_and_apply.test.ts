import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `76767676-7676-4767-8767-00000000000${n}`;
const HR = id(1), LEAD = id(2), EMP = id(3), INTERN = id(4), MGR = id(5), GUEST = id(6), ADMIN = id(7);

/** Everyone can refer or apply; hiring managers see their own job only (076). */
describe('referring and applying inside the company (076)', () => {
  let db: PGlite;
  let job = '', other = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const told = async (who: string) => (await root(`SELECT title FROM public.notifications WHERE user_id = $1 AND type = 'hiring' ORDER BY created_at`, [who])).map((n) => n.title);
  const refer = async (who: string, email: string, j = job, name = 'Asha Nair', url: string | null = null) => (await as(who, `SELECT public.refer_candidate($1, $2, $3, 'Worked with her', $4) AS id`, [j, name, email, url]))[0].id;
  const names = async (who: string) => (await as(who, `SELECT name FROM public.candidates ORDER BY name`)).map((c) => c.name);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[HR, 'Hema HR', 'hr'], [LEAD, 'Lata Lead', 'employee'], [EMP, 'Ravi Das', 'employee'], [INTERN, 'Ila Intern', 'intern'], [MGR, 'Mira Manager', 'manager'], [GUEST, 'Gita Guest', 'guest'], [ADMIN, 'Adi Admin', 'admin']]) await seedAuthUser(db, { id: i, email: `${i}@d.in`, name, role: role as any });
    await as(ADMIN, `SELECT public.set_addon_enabled('hirewise', TRUE)`);
    const add = async (title: string, mgr: string | null) => (await as(HR, `INSERT INTO public.job_openings (title, department, location, description, pay_range, hiring_manager_id) VALUES ($1, 'Design', 'Pune', 'Draw', '10 LPA', $2) RETURNING id, hiring_manager`, [title, mgr]))[0];
    const a = await add('Designer', LEAD);
    expect(a.hiring_manager).toBe('Lata Lead');
    job = a.id;
    other = (await add('Writer', null)).id;
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('employees, interns and managers can refer; guests cannot; nobody twice', async () => {
    await refer(EMP, 'Asha@x.in', job, 'Asha Nair', 'https://example.com/asha');
    await refer(INTERN, 'bela@x.in', other, 'Bela Roy');
    await refer(MGR, 'chetan@x.in', job, 'Chetan Rao');
    await expect(refer(GUEST, 'z@x.in')).rejects.toThrow(/work here|no longer/i);
    await expect(refer(INTERN, 'asha@X.in')).rejects.toThrow(/already has this person/);
    await expect(refer(EMP, `${EMP}@d.in`)).rejects.toThrow(/your own email/);
    await expect(refer(EMP, `${INTERN}@d.in`)).rejects.toThrow(/already works here/);
    await expect(refer(EMP, 'nope')).rejects.toThrow(/valid email/);
    await expect(refer(EMP, 'q@x.in', job, 'Q Q', 'javascript:alert(1)')).rejects.toThrow(/https/);
    expect((await root(`SELECT stage, score, referred_by FROM public.candidates WHERE email = 'asha@x.in'`))[0]).toEqual({ stage: 'applied', score: 0, referred_by: EMP });
    expect(await told(HR)).toContain('Ravi Das referred Asha Nair');
    expect(await told(LEAD)).toEqual(expect.arrayContaining(['You are the hiring manager for Designer', 'Ravi Das referred Asha Nair']));
  });

  it('each person sees only what they should', async () => {
    expect(await names(HR)).toEqual(['Asha Nair', 'Bela Roy', 'Chetan Rao']);
    expect(await names(LEAD)).toEqual(['Asha Nair', 'Chetan Rao']); // an employee, but it is their job to fill
    expect(await names(EMP)).toEqual([]);
    expect(await as(EMP, `SELECT name, kind, stage FROM public.my_referrals_and_applications()`)).toEqual([{ name: 'Asha Nair', kind: 'referral', stage: 'applied' }]);
    expect(await as(GUEST, `SELECT * FROM public.my_referrals_and_applications()`)).toEqual([]);
  });

  it('a hiring manager moves their own candidates only, and the referrer is told', async () => {
    const move = (who: string, email: string, stage: string) => as(who, `UPDATE public.candidates SET stage = $2 WHERE email = $1 RETURNING id`, [email, stage]);
    expect(await move(LEAD, 'asha@x.in', 'screening')).toHaveLength(1);
    expect(await move(LEAD, 'bela@x.in', 'screening')).toHaveLength(0);
    expect(await move(EMP, 'asha@x.in', 'technical')).toHaveLength(0);
    await expect(as(LEAD, `UPDATE public.candidates SET job_id = $1 WHERE email = 'asha@x.in'`, [other])).rejects.toThrow(/row-level security/);
    await expect(as(HR, `UPDATE public.candidates SET referred_by = $1 WHERE email = 'asha@x.in'`, [HR])).rejects.toThrow(/cannot be changed/);
    await move(LEAD, 'asha@x.in', 'technical');
    await move(LEAD, 'asha@x.in', 'offer');
    await as(LEAD, `UPDATE public.candidates SET stage_changed_at = '2020-01-01', closed_from = 'hired' WHERE email = 'asha@x.in'`);
    const [mine] = await as(EMP, `SELECT stage, closed_from, stage_changed_at > NOW() - INTERVAL '5 minutes' AS recent FROM public.my_referrals_and_applications()`);
    expect(mine).toEqual({ stage: 'offer', closed_from: null, recent: true });
    expect(await told(EMP)).toEqual(['Asha Nair is being reviewed', 'Asha Nair is shortlisted', 'Asha Nair has an offer']);
  });

  it('a referral that ends early shows where it ended', async () => {
    const id = await refer(EMP, 'dina@x.in', other, 'Dina Shah');
    await as(HR, `UPDATE public.candidates SET stage = 'screening' WHERE id = $1`, [id]);
    await as(HR, `UPDATE public.candidates SET stage = 'rejected' WHERE id = $1`, [id]);
    expect(await as(EMP, `SELECT stage, closed_from FROM public.my_referrals_and_applications() WHERE id = $1`, [id])).toEqual([{ stage: 'rejected', closed_from: 'screening' }]);
    expect(await told(EMP)).toContain('Dina Shah was not selected');
    await as(HR, `UPDATE public.candidates SET stage = 'screening' WHERE id = $1`, [id]);
    expect((await as(EMP, `SELECT closed_from FROM public.my_referrals_and_applications() WHERE id = $1`, [id]))[0].closed_from).toBeNull();
  });

  it('a colleague applying is known to HR and the hiring manager only, and can be taken back', async () => {
    const [{ id: app }] = await as(MGR, `SELECT public.apply_for_job($1, 'I would like to') AS id`, [job]);
    expect(await names(HR)).toContain('Mira Manager');
    expect(await names(LEAD)).toContain('Mira Manager');
    expect(await names(MGR)).not.toContain('Mira Manager');
    await expect(as(MGR, `SELECT public.apply_for_job($1)`, [job])).rejects.toThrow(/already applied/);
    await expect(as(LEAD, `SELECT public.apply_for_job($1)`, [job])).rejects.toThrow(/hiring manager for this job/);
    await expect(as(EMP, `SELECT public.withdraw_my_application($1)`, [app])).rejects.toThrow(/no longer/);
    await as(MGR, `SELECT public.withdraw_my_application($1)`, [app]);
    await as(MGR, `SELECT public.apply_for_job($1)`, [job]);
    expect(await as(MGR, `SELECT stage FROM public.my_referrals_and_applications() WHERE kind = 'application'`)).toEqual([{ stage: 'applied' }]);
  });

  it('HR cannot decide on their own application, or fake who referred someone', async () => {
    await as(HR, `SELECT public.apply_for_job($1)`, [other]);
    await expect(as(HR, `UPDATE public.candidates SET stage = 'screening' WHERE applicant_id = $1`, [HR])).rejects.toThrow(/your own application/);
    const [c] = await as(HR, `INSERT INTO public.candidates (name, email, role_title, job_id, referred_by, applicant_id) VALUES ('D', 'd@x.in', 'Writer', $1, $2, $2) RETURNING referred_by, applicant_id`, [other, EMP]);
    expect(c).toEqual({ referred_by: null, applicant_id: null });
  });

  it('a closed job takes nobody new, and employees cannot edit jobs', async () => {
    expect(await as(LEAD, `UPDATE public.job_openings SET status = 'closed' WHERE id = $1 RETURNING id`, [job])).toEqual([]);
    await as(HR, `UPDATE public.job_openings SET status = 'closed' WHERE id = $1`, [job]);
    await expect(refer(EMP, 'late@x.in')).rejects.toThrow(/closed/);
    await expect(as(HR, `UPDATE public.job_openings SET hiring_manager_id = $1`, [GUEST])).rejects.toThrow(/works here/);
    expect((await as(HR, `UPDATE public.job_openings SET hiring_manager_id = NULL WHERE id = $1 RETURNING hiring_manager`, [job]))[0].hiring_manager).toBeNull();
    expect(await names(LEAD)).toEqual([]);
  });
});
