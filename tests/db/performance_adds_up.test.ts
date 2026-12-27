import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `73737373-7373-4737-8737-00000000000${n}`;
const HR = id(1), MGR = id(2), OTHER_MGR = id(3), ANYA = id(4), RAVI = id(5), SARA = id(6), GUEST = id(7);
const ORG = '00000000-0000-4000-8000-000000000001';

/** Goals agree with their results, and reviews, feedback and skills can really be used (073). */
describe('performance adds up (073)', () => {
  let db: PGlite;
  let skill = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const dash = async (who: string) => (await as(who, 'SELECT public.get_perf_okrs_dashboard() AS d'))[0].d;
  const newGoal = async (who: string, title: string) => (await as(who, `INSERT INTO public.performance_goals (owner_id, title, cycle, scope, goal_level) VALUES ($1, $2, 'Q3 FY27', 'Personal', 'individual') RETURNING id`, [who, title]))[0].id as string;
  const steps = (...done: boolean[]) => JSON.stringify(done.map((d, i) => ({ label: `Step ${i + 1}`, done: d })));
  const goal = async (g: string) => (await asService(db, () => db.query<any>('SELECT progress, status FROM public.performance_goals WHERE id = $1', [g]))).rows[0];
  const addSteps = async (who: string, g: string, ...done: boolean[]) => (await as(who, `INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type, milestones) VALUES ($1, $2, 'Steps', 'milestone', $3::jsonb) RETURNING id`, [g, who, steps(...done)]))[0].id as string;

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[HR, 'Hema HR', 'hr'], [MGR, 'Manoj M', 'manager'], [OTHER_MGR, 'Omar O', 'manager'], [ANYA, 'Anya Rao', 'employee'], [RAVI, 'Ravi Das', 'employee'], [SARA, 'Sara Khan', 'employee'], [GUEST, 'Gita Guest', 'guest']]) {
      await seedAuthUser(db, { id: i, email: `${i}@c.in`, name, role: role as any });
    }
    await asService(db, async () => {
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'performance_okrs', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
      await db.query('UPDATE public.profiles SET manager_id = $1 WHERE id = ANY ($2::uuid[])', [MGR, [ANYA, RAVI]]);
      await db.query('UPDATE public.profiles SET manager_id = $1 WHERE id = $2', [OTHER_MGR, SARA]);
      skill = (await db.query<any>(`INSERT INTO public.perf_competencies (organisation_id, code, name, expected_level) VALUES ($1, 'CARE', 'Customer care', 3) RETURNING id`, [ORG])).rows[0].id;
    });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('a goal cannot say 100% while its results say 0', async () => {
    const g = await newGoal(ANYA, 'Launch the page');
    await as(ANYA, `UPDATE public.performance_goals SET progress = 70, status = 'on_track' WHERE id = $1`, [g]);
    const kr = await addSteps(ANYA, g, false, false, false);
    expect((await goal(g)).progress).toBe(0);
    await expect(as(ANYA, `UPDATE public.performance_goals SET progress = 100, status = 'completed' WHERE id = $1`, [g])).rejects.toThrow(/measured by its results/);
    await as(ANYA, 'UPDATE public.perf_key_results SET milestones = $2::jsonb WHERE id = $1', [kr, steps(true, true, false)]);
    expect((await goal(g)).progress).toBe(67);
    // Other changes to the goal still work, and cannot smuggle in a status.
    await as(ANYA, `UPDATE public.performance_goals SET title = 'Launch the new page', status = 'completed' WHERE id = $1`, [g]);
    expect(await goal(g)).toEqual({ progress: 67, status: 'on_track' });
    await as(ANYA, 'UPDATE public.perf_key_results SET milestones = $2::jsonb WHERE id = $1', [kr, steps(true, true, true)]);
    expect(await goal(g)).toEqual({ progress: 100, status: 'completed' });
  });

  it('a goal without results is still moved by hand, and with the add-on off so is every goal', async () => {
    const g = await newGoal(RAVI, 'Read two books');
    await as(RAVI, 'UPDATE public.performance_goals SET progress = 50 WHERE id = $1', [g]);
    expect((await goal(g)).progress).toBe(50);
    const h = await newGoal(RAVI, 'With steps');
    await addSteps(RAVI, h, false);
    const set = (on: boolean) => asService(db, () => db.query(`UPDATE public.org_plugins SET enabled = $2 WHERE organisation_id = $1 AND plugin_id = 'performance_okrs'`, [ORG, on]));
    await set(false);
    await as(RAVI, 'UPDATE public.performance_goals SET progress = 30 WHERE id = $1', [h]);
    expect((await goal(h)).progress).toBe(30);
    await set(true);
  });

  it('an owner can remove a goal nobody has worked on, results included; after that only HR can', async () => {
    const fresh = await newGoal(ANYA, 'Added by mistake');
    await addSteps(ANYA, fresh, false, false);
    expect(await as(RAVI, 'DELETE FROM public.performance_goals WHERE id = $1 RETURNING id', [fresh])).toHaveLength(0);
    expect(await as(ANYA, 'DELETE FROM public.performance_goals WHERE id = $1 RETURNING id', [fresh])).toHaveLength(1);
    const begun = await newGoal(ANYA, 'Half done');
    await as(ANYA, 'UPDATE public.performance_goals SET progress = 40 WHERE id = $1', [begun]);
    expect(await as(ANYA, 'DELETE FROM public.performance_goals WHERE id = $1 RETURNING id', [begun])).toHaveLength(0);
    expect(await as(MGR, 'DELETE FROM public.performance_goals WHERE id = $1 RETURNING id', [begun])).toHaveLength(0);
    expect(await as(HR, 'DELETE FROM public.performance_goals WHERE id = $1 RETURNING id', [begun])).toHaveLength(1);
  });

  it('starting a review round gives everyone with a manager a review they can fill in', async () => {
    const start = `SELECT public.start_review_round($1, '2026-10-01', '2026-12-31', CURRENT_DATE + 10) AS r`;
    await expect(as(MGR, start, ['Q3 FY27'])).rejects.toThrow(/Only HR/);
    expect((await as(HR, start, ['Q3 FY27']))[0].r).toMatchObject({ started: 3 });
    await expect(as(HR, start, ['q3 fy27'])).rejects.toThrow(/already a review round/);

    const mine = (await dash(ANYA)).reviews;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ employee_id: ANYA, reviewer_id: MGR, cycle: 'Q3 FY27', self_status: 'pending', manager_status: 'scheduled' });
    expect(await as(ANYA, `SELECT link_url FROM public.notifications WHERE title LIKE 'Your review has started%'`)).toEqual([{ link_url: '/performance-okrs/reviews' }]);

    expect(await as(ANYA, `UPDATE public.performance_reviews SET self_assessment = 'Went well', self_status = 'submitted' WHERE id = $1 RETURNING id`, [mine[0].id])).toHaveLength(1);
    expect(await as(OTHER_MGR, `UPDATE public.performance_reviews SET rating = 'Outstanding', manager_status = 'completed' WHERE id = $1 RETURNING id`, [mine[0].id])).toHaveLength(0);
    expect(await as(MGR, `UPDATE public.performance_reviews SET rating = 'Outstanding', manager_status = 'completed', manager_assessment = 'Yes' WHERE id = $1 RETURNING id`, [mine[0].id])).toHaveLength(1);
    expect((await dash(ANYA)).reviews[0].rating).toBe('Outstanding');
  });

  it('people can ask for feedback on themselves or their team, not on others', async () => {
    const ask = 'SELECT public.ask_for_feedback($1, $2::uuid[], $3, $4) AS r';
    await expect(as(ANYA, ask, [SARA, [RAVI], 'peer', false])).rejects.toThrow(/about yourself or people who report to you/);
    await expect(as(OTHER_MGR, ask, [ANYA, [RAVI], 'peer', false])).rejects.toThrow(/about yourself/);
    await expect(as(GUEST, ask, [GUEST, [RAVI], 'peer', false])).rejects.toThrow();
    await expect(as(ANYA, ask, [ANYA, [ANYA, GUEST], 'peer', false])).rejects.toThrow(/Choose who to ask/);
    await expect(as(MGR, ask, [ANYA, [RAVI, SARA, RAVI], 'peer', true])).rejects.toThrow(/at least three/);
    const r = (await as(ANYA, ask, [ANYA, [RAVI], 'peer', false]))[0].r;
    expect((await dash(RAVI)).my_360_pending).toMatchObject([{ request_id: r, subject_name: 'Anya Rao', is_anonymous: false }]);
    await as(RAVI, `SELECT public.submit_360_feedback($1, 4, 'Clear', 'Slow down')`, [r]);
    expect((await as(ANYA, 'SELECT public.get_360_aggregated_feedback() AS f'))[0].f[0]).toMatchObject({ asked_count: 1, responses_count: 1, waiting_for_more: false, items: [{ respondent_name: 'Ravi Das' }] });
    // Their own manager and HR can read it. A manager of another team cannot.
    expect((await as(MGR, 'SELECT public.get_360_aggregated_feedback($1) AS f', [ANYA]))[0].f).toHaveLength(1);
    await expect(as(OTHER_MGR, 'SELECT public.get_360_aggregated_feedback($1) AS f', [ANYA])).rejects.toThrow(/Not authorised/);
    expect((await dash(MGR)).team_360).toMatchObject([{ subject_name: 'Anya Rao', asked_count: 1, replied_count: 1 }]);
    expect((await dash(OTHER_MGR)).team_360).toHaveLength(0);
  });

  it('nameless feedback stays hidden until three people have answered, and keeps no time or name', async () => {
    const r = (await as(MGR, 'SELECT public.ask_for_feedback($1, $2::uuid[], $3, TRUE) AS r', [ANYA, [RAVI, SARA, OTHER_MGR], 'peer']))[0].r;
    const seen = async (who: string) => (await as(who, 'SELECT public.get_360_aggregated_feedback($1) AS f', [ANYA]))[0].f.find((x: any) => x.request_id === r);
    for (const who of [RAVI, SARA]) await as(who, `SELECT public.submit_360_feedback($1, 3, 'secret words', '')`, [r]);
    for (const who of [ANYA, MGR, HR]) expect(await seen(who)).toMatchObject({ responses_count: 2, waiting_for_more: true, avg_rating: null, items: [] });
    expect(await as(HR, 'SELECT submitted_at FROM public.perf_feedback_360_assignments WHERE request_id = $1 AND submitted_at IS NOT NULL', [r])).toHaveLength(0);
    await as(OTHER_MGR, `SELECT public.submit_360_feedback($1, 5, 'third', '')`, [r]);
    const open = await seen(ANYA);
    expect(open).toMatchObject({ responses_count: 3, waiting_for_more: false });
    expect(open.items.map((x: any) => [x.respondent_name, x.submitted_day])).toEqual([['Anonymous', null], ['Anonymous', null], ['Anonymous', null]]);
  });

  it('"them and their manager" means their own manager, not every manager', async () => {
    await as(RAVI, `INSERT INTO public.perf_continuous_feedback (from_user_id, to_user_id, kind, visibility, message) VALUES ($1, $2, 'development', 'manager_and_employee', 'Share drafts sooner')`, [RAVI, ANYA]);
    const sees = async (who: string) => (await as(who, `SELECT id FROM public.perf_continuous_feedback WHERE message = 'Share drafts sooner'`)).length;
    expect([await sees(ANYA), await sees(MGR), await sees(HR), await sees(OTHER_MGR), await sees(SARA), await sees(GUEST)]).toEqual([1, 1, 1, 0, 0, 0]);
    expect(await as(ANYA, `SELECT title FROM public.notifications WHERE title = 'Ravi Das left you feedback'`)).toHaveLength(1);
  });

  it('a manager records a skill level, and raising it closes the gap', async () => {
    const set = 'SELECT public.set_skill_level($1, $2, $3)';
    const gaps = async (who: string) => (await as(who, 'SELECT public.get_competency_gaps() AS g'))[0].g;
    await expect(as(ANYA, set, [ANYA, skill, 5])).rejects.toThrow(/Your manager or HR/);
    await expect(as(OTHER_MGR, set, [ANYA, skill, 1])).rejects.toThrow(/report to you/);
    await as(MGR, set, [ANYA, skill, 1]);
    expect(await gaps(ANYA)).toMatchObject([{ competency_name: 'Customer care', current_level: 1, expected_level: 3 }]);
    await as(HR, set, [ANYA, skill, 3]);
    expect(await gaps(ANYA)).toHaveLength(0);
  });
});
