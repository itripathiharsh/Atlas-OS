import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `81111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const U = { admin: id(1), ceo: id(2), hr: id(3), mgr: id(4), lead: id(5), emp: id(6), report: id(7), other: id(8), guest: id(9), joiner: id(10), later: id(11), done: id(12), left: id(13) };
const ORG = '00000000-0000-4000-8000-000000000001';

describe('giving courses to people (081)', () => {
  let db: PGlite;
  let course: string;
  const one = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0];
  const many = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows;
  const assign = (who: string, people: string[], due: string | null = null, c = course) =>
    asUser(db, who, async () => (await one(`SELECT public.assign_lms_course($1, $2::uuid[], $3::date) AS r`, [c, people, due])).r);
  const names = (who: string) => asUser(db, who, async () => (await many(`SELECT name FROM public.people_for_course($1)`, [course])).map((r) => r.name));
  const enrolment = (user: string, c = course) => one(`SELECT status, assignment_type, due_date::text, assigned_by FROM public.lms_enrollments WHERE course_id = $1 AND user_id = $2`, [c, user]);
  const told = async (user: string) => (await many(`SELECT title, subtitle FROM public.notifications WHERE user_id = $1 AND type = 'lms_course_assigned' ORDER BY created_at`, [user]));
  const newCourse = (title: string, status = 'published', joining = false) => asUser(db, U.hr, async () =>
    (await one(`INSERT INTO public.lms_courses (title, status, is_mandatory_onboarding) VALUES ($1, $2, $3) RETURNING id`, [title, status, joining])).id as string);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    // Admin <- manager <- team lead <- report. "Other" reports to nobody.
    for (const [key, role, boss] of [['admin', 'super_admin'], ['ceo', 'ceo'], ['hr', 'hr'], ['mgr', 'manager'], ['lead', 'team_lead', U.mgr], ['emp', 'employee', U.mgr],
      ['report', 'employee', U.lead], ['other', 'employee'], ['guest', 'guest', U.lead], ['joiner', 'intern', U.lead], ['later', 'employee'], ['done', 'employee'], ['left', 'employee', U.lead]] as Array<[keyof typeof U, string, string?]>) {
      await seedAuthUser(db, { id: U[key], email: `${key}@t.in`, name: key, role, managerId: boss } as any);
    }
    await db.query(`UPDATE public.profiles SET account_status = 'deactivated' WHERE id = $1`, [U.left]);
    await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'atlas_learn', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
    course = await newCourse('Data safety');
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('shows each person only the people they may give a course to', async () => {
    expect(await names(U.lead)).toEqual(['joiner', 'report']);
    expect(await names(U.mgr)).toEqual(['emp', 'joiner', 'lead', 'report']);
    for (const who of [U.hr, U.ceo, U.admin]) {
      const all = await names(who);
      expect(all).toContain('other');
      expect(all).not.toContain('guest');
      expect(all).not.toContain('left');
    }
    expect(await names(U.emp)).toEqual([]);
    expect(await names(U.guest)).toEqual([]);
  });

  it('a team lead gives a course to their own person, who is told once', async () => {
    expect(await assign(U.lead, [U.report], '2099-01-05')).toMatchObject({ given: 1, already_had: 0 });
    expect(await enrolment(U.report)).toEqual({ status: 'enrolled', assignment_type: 'mandatory', due_date: '2099-01-05', assigned_by: U.lead });
    expect(await assign(U.lead, [U.report, U.report], '2099-01-05')).toMatchObject({ given: 0, already_had: 1 });
    expect(await told(U.report)).toEqual([{ title: 'Course to finish: Data safety', subtitle: 'lead asked you to do this course by 5 Jan 2099.' }]);
    expect(await assign(U.lead, [U.report], '2099-02-01')).toMatchObject({ given: 0, date_changed: 1 });
  });

  it('refuses people outside the team, and then changes nobody', async () => {
    for (const target of [U.other, U.mgr, U.lead]) await expect(assign(U.lead, [U.joiner, target])).rejects.toThrow(/You cannot assign a course to/);
    expect(await enrolment(U.joiner)).toBeUndefined();
    await expect(assign(U.mgr, [U.other])).rejects.toThrow(/You cannot assign a course to other/);
    for (const target of [U.guest, U.left]) await expect(assign(U.hr, [target])).rejects.toThrow(/You cannot assign a course to/);
    for (const who of [U.emp, U.joiner, U.guest]) await expect(assign(who, [U.report])).rejects.toThrow(/Only HR, admins, managers and team leads/);
    await expect(asUser(db, U.lead, () => db.query(`INSERT INTO public.lms_enrollments (course_id, user_id) VALUES ($1, $2)`, [course, U.joiner]))).rejects.toThrow(/row-level security/);
  });

  it('a manager reaches further down the line, HR and the CEO reach everyone', async () => {
    const c = await newCourse('Reach');
    expect(await assign(U.mgr, [U.report, U.lead], null, c)).toMatchObject({ given: 2 });
    expect(await assign(U.hr, [U.other], null, c)).toMatchObject({ given: 1 });
    expect(await assign(U.ceo, [U.mgr], null, c)).toMatchObject({ given: 1 });
  });

  it('needs a published course, a person and a date that has not passed', async () => {
    const draft = await newCourse('Not ready', 'draft');
    await expect(assign(U.hr, [U.other], null, draft)).rejects.toThrow(/Publish this course/);
    await expect(assign(U.hr, [])).rejects.toThrow(/Choose at least one person/);
    await expect(assign(U.hr, [U.other], '2020-01-01')).rejects.toThrow(/already passed/);
  });

  it('leaves people who finished it alone', async () => {
    const c = await newCourse('Short one');
    const lesson = await asUser(db, U.hr, () => one(`INSERT INTO public.lms_lessons (course_id, title, content_type, content_body) VALUES ($1, 'L', 'text', 'x') RETURNING id`, [c]));
    await asUser(db, U.report, () => db.query(`SELECT public.complete_lms_lesson($1)`, [lesson.id]));
    expect(await assign(U.lead, [U.report, U.joiner], null, c)).toMatchObject({ given: 1, already_finished: 1 });
    expect((await enrolment(U.report, c)).status).toBe('completed');
    await expect(asUser(db, U.lead, () => db.query(`SELECT public.assign_lms_course_for_gap($1, $2)`, [U.report, c]))).rejects.toThrow(/already finished/);
  });

  it('the Performance button follows the same rules', async () => {
    const c = await newCourse('Gap');
    const r = await asUser(db, U.lead, () => one(`SELECT public.assign_lms_course_for_gap($1, $2, NULL, 'It helps with writing.') AS r`, [U.report, c]));
    expect(r.r.enrollment_id).toBeTruthy();
    expect((await told(U.report)).at(-1).subtitle).toBe('lead asked you to do this course. It helps with writing.');
    await expect(asUser(db, U.lead, () => db.query(`SELECT public.assign_lms_course_for_gap($1, $2)`, [U.other, c]))).rejects.toThrow(/You cannot assign/);
  });

  it('a mistake can be taken back, and started work is kept', async () => {
    const c = await newCourse('Oops');
    const lessons = [];
    for (const t of ['A', 'B']) lessons.push((await asUser(db, U.hr, () => one(`INSERT INTO public.lms_lessons (course_id, title, content_type, content_body) VALUES ($1, $2, 'text', 'x') RETURNING id`, [c, t]))).id);
    await assign(U.lead, [U.report, U.joiner], null, c);
    await asUser(db, U.report, () => db.query(`SELECT public.complete_lms_lesson($1)`, [lessons[0]]));
    const back = (who: string, user: string) => asUser(db, who, () => db.query(`SELECT public.unassign_lms_course($1, $2)`, [c, user]));
    await expect(back(U.emp, U.joiner)).rejects.toThrow(/cannot change/);
    await expect(back(U.joiner, U.joiner)).rejects.toThrow(/cannot change/);
    await back(U.lead, U.joiner);
    await back(U.lead, U.report);
    expect(await enrolment(U.joiner, c)).toBeUndefined();
    expect(await enrolment(U.report, c)).toMatchObject({ status: 'in_progress', assignment_type: 'optional', due_date: null });
    expect((await told(U.joiner)).some((n) => n.title.includes('Oops'))).toBe(false);
  });

  it('new joiners get the required courses, whichever comes first', async () => {
    await asService(db, () => db.query(`INSERT INTO public.hr_onboarding (user_id, start_date, status) VALUES ($1, CURRENT_DATE - 5, 'completed')`, [U.done]));
    await asService(db, () => db.query(`INSERT INTO public.hr_onboarding (user_id, start_date, status) VALUES ($1, CURRENT_DATE, 'in_progress')`, [U.joiner]));
    const c = await newCourse('Welcome', 'draft', true);
    expect(await enrolment(U.joiner, c)).toBeUndefined();
    await asUser(db, U.hr, () => db.query(`UPDATE public.lms_courses SET status = 'published' WHERE id = $1`, [c]));
    expect((await enrolment(U.joiner, c)).assignment_type).toBe('onboarding');
    await asUser(db, U.hr, () => db.query(`INSERT INTO public.hr_onboarding (user_id, start_date, status) VALUES ($1, CURRENT_DATE + 10, 'upcoming')`, [U.later]));
    const days = await one(`SELECT due_date - CURRENT_DATE AS n FROM public.lms_enrollments WHERE course_id = $1 AND user_id = $2`, [c, U.later]);
    expect(Number(days.n)).toBe(40);
    expect((await told(U.later)).length).toBe(1);
    // Not the ordinary courses, not people who joined long ago, and not while Learning is switched off.
    expect((await one(`SELECT count(*)::int AS n FROM public.lms_enrollments WHERE user_id = $1`, [U.later])).n).toBe(1);
    expect(await enrolment(U.done, c)).toBeUndefined();
    await db.query(`UPDATE public.org_plugins SET enabled = FALSE WHERE organisation_id = $1 AND plugin_id = 'atlas_learn'`, [ORG]);
    await asService(db, () => db.query(`INSERT INTO public.hr_onboarding (user_id, start_date, status) VALUES ($1, CURRENT_DATE, 'in_progress')`, [U.other]));
    await db.query(`UPDATE public.org_plugins SET enabled = TRUE WHERE organisation_id = $1 AND plugin_id = 'atlas_learn'`, [ORG]);
    expect(await enrolment(U.other, c)).toBeUndefined();
  });
});
