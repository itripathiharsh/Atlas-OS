import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `85858585-8585-4858-8585-0000000000${String(n).padStart(2, '0')}`;
const U = { hr: id(1), ceo: id(2), mgr: id(3), mgr2: id(4), lead: id(5), emp: id(6), guest: id(7) };
const ORG = '00000000-0000-4000-8000-000000000001';

describe('managers add courses (085)', () => {
  let db: PGlite;
  let hrCourse = '', mine = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const add = async (who: string, title: string, joining = false, by: string | null = null) => (await as(who, `INSERT INTO public.lms_courses (title, status, is_mandatory_onboarding, created_by) VALUES ($1, 'published', $2, $3) RETURNING id, created_by`, [title, joining, by]))[0];
  const lesson = (who: string, course: string) => as(who, `INSERT INTO public.lms_lessons (course_id, title, content_type, content_body) VALUES ($1, 'L', 'text', 'x') RETURNING id`, [course]);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [key, role, boss] of [['hr', 'hr'], ['ceo', 'ceo'], ['mgr', 'manager'], ['mgr2', 'manager'], ['lead', 'team_lead', U.mgr], ['emp', 'employee', U.mgr], ['guest', 'guest']] as Array<[keyof typeof U, string, string?]>) await seedAuthUser(db, { id: U[key], email: `${key}@t85.in`, name: key, role, managerId: boss } as any);
    await asService(db, () => db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'atlas_learn', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]));
    hrCourse = (await add(U.hr, 'HR course')).id;
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('a manager and the CEO add a course in their own name, whatever the browser says', async () => {
    const made = await add(U.mgr, 'Go for beginners', false, U.hr);
    expect(made.created_by).toBe(U.mgr);
    mine = made.id;
    expect((await add(U.ceo, 'Our story')).created_by).toBe(U.ceo);
    expect(await lesson(U.mgr, mine)).toHaveLength(1);
    const [quiz] = await as(U.mgr, `INSERT INTO public.lms_assessments (course_id, title) VALUES ($1, 'Q') RETURNING id`, [mine]);
    expect(await as(U.mgr, `INSERT INTO public.lms_questions (assessment_id, prompt, question_type, options, correct_option) VALUES ($1, '1+1', 'mcq', '["1","2"]', '2') RETURNING id`, [quiz.id])).toHaveLength(1);
    // Everyone sees the course, and the answers stay hidden.
    expect(await as(U.emp, 'SELECT id FROM public.lms_courses WHERE id = $1', [mine])).toHaveLength(1);
    for (const who of [U.emp, U.mgr2]) expect(await as(who, 'SELECT id FROM public.lms_questions')).toEqual([]);
  });

  it('they can give it to their own team', async () => {
    expect((await as(U.mgr, 'SELECT public.assign_lms_course($1, ARRAY[$2]::uuid[], NULL, NULL) AS r', [mine, U.emp]))[0].r).toMatchObject({ given: 1 });
  });

  it('but cannot touch a course somebody else made', async () => {
    for (const course of [hrCourse, mine]) {
      await expect(lesson(U.mgr2, course)).rejects.toThrow(/row-level security/);
      expect(await as(U.mgr2, `UPDATE public.lms_courses SET title = 'x' WHERE id = $1 RETURNING id`, [course])).toEqual([]);
    }
    expect(await as(U.mgr, `UPDATE public.lms_lessons SET title = 'x' WHERE course_id = $1 RETURNING id`, [hrCourse])).toEqual([]);
    // HR still looks after all of them, and does not become the maker by editing.
    expect(await as(U.hr, 'UPDATE public.lms_courses SET title = title, created_by = $1 WHERE id = $2 RETURNING created_by', [U.hr, mine])).toEqual([{ created_by: U.mgr }]);
    expect(await lesson(U.hr, mine)).toHaveLength(1);
  });

  it('only HR makes a course required for new joiners', async () => {
    await expect(add(U.mgr, 'For all', true)).rejects.toThrow(/row-level security/);
    await expect(as(U.mgr, 'UPDATE public.lms_courses SET is_mandatory_onboarding = TRUE WHERE id = $1', [mine])).rejects.toThrow(/row-level security/);
    expect((await add(U.hr, 'POSH', true)).id).toBeTruthy();
  });

  it('team leads, employees and guests still cannot add one', async () => {
    for (const who of [U.lead, U.emp, U.guest]) await expect(add(who, 'x')).rejects.toThrow(/row-level security/);
    await expect(lesson(U.lead, mine)).rejects.toThrow(/row-level security/);
  });
});
