import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `82828282-8282-4828-8282-0000000000${String(n).padStart(2, '0')}`;
const U = { ceo: id(1), mgr: id(2), lead: id(3), emp: id(4), deep: id(5), other: id(6), guest: id(7), hr: id(8), left: id(9), boss2: id(10) };

/** The CEO, managers and team leads hand out tasks (082). */
describe('leaders give tasks to their people (082)', () => {
  let db: PGlite;
  let mine = '', theirs = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const add = (who: string, project: string, to: string | null) => as(who, `INSERT INTO public.tasks (project_id, assignee_id, title, status, due_date) VALUES ($1, $2, 'T', 'todo', '2027-01-10') RETURNING id`, [project, to]);
  const give = (who: string, task: string, to: string | null) => as(who, 'UPDATE public.tasks SET assignee_id = $1 WHERE id = $2 RETURNING id', [to, task]);
  const members = async (project: string) => (await root('SELECT p.name FROM public.project_members m JOIN public.profiles p ON p.id = m.user_id WHERE m.project_id = $1 ORDER BY 1', [project])).map((r) => r.name);
  const joinable = async (who: string, project: string) => (await as(who, 'SELECT name FROM public.people_for_task($1) WHERE can_add', [project])).map((r) => r.name);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    // ceo; mgr <- lead <- deep; mgr <- emp; "other" has another manager.
    for (const [key, role, boss] of [['ceo', 'ceo'], ['mgr', 'manager'], ['boss2', 'manager'], ['hr', 'hr'], ['lead', 'team_lead', U.mgr], ['emp', 'employee', U.mgr], ['deep', 'intern', U.lead], ['other', 'employee', U.boss2], ['guest', 'guest', U.mgr], ['left', 'employee', U.mgr]] as Array<[keyof typeof U, string, string?]>) {
      await seedAuthUser(db, { id: U[key], email: `${key}@t82.in`, name: key, role, managerId: boss } as any);
    }
    await root(`UPDATE public.profiles SET account_status = 'deactivated' WHERE id = $1`, [U.left]);
    const project = async (name: string, owner: string) => (await root(`INSERT INTO public.projects (name, description, deadline, owner_id) VALUES ($1, '', '2027-01-31', $2) RETURNING id`, [name, owner]))[0].id;
    mine = await project('Mine', U.mgr);
    theirs = await project('Theirs', U.boss2);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('shows leaders who could join the project, and nobody else', async () => {
    expect(await joinable(U.mgr, mine)).toEqual(['deep', 'emp', 'lead']);
    expect(await joinable(U.ceo, mine)).toEqual(['boss2', 'deep', 'emp', 'hr', 'lead', 'other']);
    for (const who of [U.lead, U.emp, U.hr, U.boss2, U.guest]) expect(await joinable(who, mine)).toEqual([]);
    expect(await joinable(U.mgr, theirs)).toEqual([]);
  });

  it('a manager gives a task to their own person, who joins the project with it', async () => {
    expect(await add(U.mgr, mine, U.emp)).toHaveLength(1);
    expect(await members(mine)).toEqual(['emp']);
    expect(await as(U.emp, 'SELECT id FROM public.projects WHERE id = $1', [mine])).toHaveLength(1);
    // An employee on the project still picks from the project team.
    expect(await joinable(U.emp, mine)).toEqual([]);
    await expect(add(U.emp, mine, U.deep)).rejects.toThrow(/not on this project/);
  });

  it('refuses people the manager does not lead, and leaves the project as it was', async () => {
    for (const to of [U.other, U.guest, U.left]) await expect(add(U.mgr, mine, to)).rejects.toThrow(/not on this project/);
    // Not on a project they cannot open, even for their own person.
    await expect(add(U.mgr, theirs, U.emp)).rejects.toThrow(/not on this project/);
    expect(await members(mine)).toEqual(['emp']);
    expect(await members(theirs)).toEqual([]);
  });

  it('a team lead on the project can bring in their own person', async () => {
    await expect(add(U.lead, mine, U.deep)).rejects.toThrow(/not on this project/);
    await root('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)', [mine, U.lead]);
    const [task] = await add(U.lead, mine, null);
    expect(await give(U.lead, task.id, U.deep)).toHaveLength(1);
    expect(await members(mine)).toEqual(['deep', 'emp', 'lead']);
    await expect(give(U.lead, task.id, U.other)).rejects.toThrow(/other is not on this project/);
  });

  it('the CEO gives, moves and works on a task in any project', async () => {
    const [task] = await add(U.ceo, theirs, U.other);
    expect(await give(U.ceo, task.id, U.emp)).toHaveLength(1);
    expect(await members(theirs)).toEqual(['emp', 'other']);
    await expect(give(U.ceo, task.id, U.guest)).rejects.toThrow(/not on this project/);
    expect(await as(U.ceo, `INSERT INTO public.task_checklists (task_id, text, assignee_id) VALUES ($1, 'Part', $2) RETURNING id`, [task.id, U.other])).toHaveLength(1);
    expect(await as(U.ceo, `INSERT INTO public.task_comments (task_id, author_id, content) VALUES ($1, $2, 'Hi') RETURNING id`, [task.id, U.ceo])).toHaveLength(1);
    await expect(as(U.ceo, `INSERT INTO public.task_comments (task_id, author_id, content) VALUES ($1, $2, 'Hi') RETURNING id`, [task.id, U.emp])).rejects.toThrow(/row-level security/);
    // Someone from another project still cannot touch it.
    expect(await give(U.mgr, task.id, U.mgr)).toHaveLength(0);
  });

  it('without a project: the CEO sees all staff, a manager their whole line', async () => {
    const list = async (who: string) => (await as(who, 'SELECT name FROM public.people_for_task(NULL)')).map((r) => r.name);
    expect(await list(U.ceo)).toEqual(['boss2', 'ceo', 'deep', 'emp', 'hr', 'lead', 'mgr', 'other']);
    expect(await list(U.mgr)).toEqual(['deep', 'emp', 'lead', 'mgr']);
    expect(await list(U.guest)).toEqual([]);
  });
});
