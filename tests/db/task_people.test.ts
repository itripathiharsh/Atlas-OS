import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `78787878-7878-4787-8787-00000000000${n}`;
const LEAD = id(1), EMP = id(2), MATE = id(3), OUT = id(4), GUEST = id(5), CEO = id(6), MET = id(7), HR = id(8);

/** A task goes to someone on the project; the form and the database use the same list (078). */
describe('who a task can be given to (078)', () => {
  let db: PGlite;
  let project = '', task = '', met = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const list = async (who: string, pr: string | null = project, t: string | null = null) => (await as(who, 'SELECT * FROM public.people_for_task($1, $2)', [pr, t])).map((r) => r.name);
  const give = (who: string, to: string | null, t = task) => as(who, 'UPDATE public.tasks SET assignee_id = $1 WHERE id = $2 RETURNING id', [to, t]);
  const part = (who: string, to: string | null, t = task) => as(who, `INSERT INTO public.task_checklists (task_id, text, assignee_id) VALUES ($1, 'Part', $2) RETURNING id`, [t, to]);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[LEAD, 'Lata', 'manager'], [EMP, 'Emi', 'employee'], [MATE, 'Mate', 'intern'], [OUT, 'Out', 'employee'], [GUEST, 'Gita', 'guest'], [CEO, 'Chief', 'ceo'], [MET, 'Met', 'employee'], [HR, 'Hema', 'hr']]) await seedAuthUser(db, { id: i, email: `${i}@d.in`, name, role: role as any });
    project = (await root(`INSERT INTO public.projects (name, description, deadline, owner_id) VALUES ('Payroll', '', '2027-01-31', $1) RETURNING id`, [LEAD]))[0].id;
    for (const u of [EMP, MATE]) await root('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)', [project, u]);
    const meeting = (await root(`INSERT INTO public.meetings (project_id, lead_id, title, date, time) VALUES ($1, $2, 'Sync', '2027-01-05', '11:00') RETURNING id`, [project, LEAD]))[0].id;
    await root('INSERT INTO public.meeting_participants (meeting_id, user_id) VALUES ($1, $2)', [meeting, MET]);
    const add = async (m: string | null) => (await root(`INSERT INTO public.tasks (project_id, assignee_id, meeting_id, title, status, due_date) VALUES ($1, $2, $3, 'T', 'todo', '2027-01-10') RETURNING id`, [project, EMP, m]))[0].id;
    task = await add(null);
    met = await add(meeting);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('lists the project team only, and nothing for people outside it', async () => {
    expect(await list(EMP)).toEqual(['Emi', 'Lata', 'Mate']);
    expect(await list(EMP, project, task)).toEqual(['Emi', 'Lata', 'Mate']);
    // The CEO also sees who could join the project (082), marked as not on it yet.
    expect((await as(CEO, 'SELECT name FROM public.people_for_task($1) WHERE NOT can_add', [project])).map((r) => r.name)).toEqual(['Chief', 'Emi', 'Lata', 'Mate']);
    for (const who of [OUT, GUEST, HR]) expect(await list(who)).toEqual([]);
    expect(await list(OUT, null, task)).toEqual([]);
    await root('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)', [project, GUEST]);
    expect((await as(EMP, 'SELECT name FROM public.people_for_task($1) WHERE is_guest', [project]))).toEqual([{ name: 'Gita' }]);
    await root(`UPDATE public.profiles SET account_status = 'deactivated' WHERE id = $1`, [GUEST]);
    expect(await list(EMP)).not.toContain('Gita');
    await expect(give(EMP, GUEST)).rejects.toThrow(/not on this project/);
  });

  it('refuses a new owner who is not on the project, for tasks and subtasks', async () => {
    await expect(give(EMP, OUT)).rejects.toThrow(/Out is not on this project/);
    await expect(part(EMP, OUT)).rejects.toThrow(/Out is not on this project/);
    await expect(as(LEAD, `INSERT INTO public.tasks (project_id, assignee_id, title, status, due_date) VALUES ($1, $2, 'N', 'todo', '2027-01-10')`, [project, OUT])).rejects.toThrow(/not on this project/);
    expect(await give(EMP, MATE)).toHaveLength(1);
    expect(await part(EMP, MATE)).toHaveLength(1);
    expect(await part(EMP, null)).toHaveLength(1);
    expect(await give(LEAD, null)).toHaveLength(1);
    expect(await as(LEAD, `UPDATE public.project_members SET role = 'x' WHERE user_id = $1 RETURNING role`, [EMP])).toHaveLength(1);
  });

  it('someone who already has the task stays in the list, keeps it, and can own its subtasks', async () => {
    await root('UPDATE public.tasks SET assignee_id = $1 WHERE id = $2', [OUT, task]);
    expect(await list(EMP, project, task)).toEqual(['Emi', 'Lata', 'Mate', 'Out']);
    expect(await list(OUT, project, task)).toContain('Out');
    expect(await as(OUT, `UPDATE public.tasks SET status = 'in_progress' WHERE id = $1 RETURNING status`, [task])).toHaveLength(1);
    expect(await part(EMP, OUT)).toHaveLength(1);
  });

  it('a meeting task can go to someone who was in the meeting, but not its parts', async () => {
    expect((await as(EMP, 'SELECT name, on_project FROM public.people_for_task($1, $2) WHERE NOT on_project', [project, met]))).toEqual([{ name: 'Met', on_project: false }]);
    await expect(part(EMP, MET, met)).rejects.toThrow(/not on this project/);
    expect(await give(EMP, MET, met)).toHaveLength(1);
    expect(await part(EMP, MET, met)).toHaveLength(1);
  });

  it('onboarding can still hand its own tasks to a new joiner who is not on the project', async () => {
    await root(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) SELECT organisation_id, 'employee_onboarding', TRUE FROM public.profiles WHERE id = $1 ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [HR]);
    const tpl = (await root(`INSERT INTO public.onboarding_templates (organisation_id, name) SELECT organisation_id, 'Joiner' FROM public.profiles WHERE id = $1 RETURNING id, organisation_id`, [HR]))[0];
    await root(`INSERT INTO public.onboarding_template_items (organisation_id, template_id, title, owner_role, due_offset_days, position) VALUES ($1, $2, 'Bring your papers', 'employee', 1, 0)`, [tpl.organisation_id, tpl.id]);
    await as(HR, 'SELECT public.create_onboarding_journey($1, $2::date, $3)', [MET, '2027-01-04', tpl.id]);
    expect(await root(`SELECT assignee_id FROM public.tasks WHERE title = '[Onboarding] Bring your papers'`)).toEqual([{ assignee_id: MET }]);
  });

  it('a task without a project shows the people you work with, never guests', async () => {
    await root(`UPDATE public.profiles SET account_status = 'active' WHERE id = $1`, [GUEST]);
    await root('UPDATE public.profiles SET manager_id = $1 WHERE id = $2', [LEAD, EMP]);
    expect(await list(LEAD, null)).toEqual(['Emi', 'Lata']);
    expect(await list(HR, null)).toEqual(expect.arrayContaining(['Out', 'Emi', 'Chief']));
    expect(await list(HR, null)).not.toContain('Gita');
    expect(await list(GUEST, null)).toEqual([]);
  });
});
