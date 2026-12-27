import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `91919191-9191-4919-8919-0000000000${String(n).padStart(2, '0')}`;

describe('reminders for overdue tasks (091)', () => {
  let db: PGlite;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: id(1), email: 'worker@t91.in', name: 'Worker', role: 'employee', orgId: ORG } as any);
    await db.exec('SET session_replication_role = replica');
    const task = (n: number, title: string, status: string, due: string, who: string | null) =>
      db.query(`INSERT INTO public.tasks (id, title, status, due_date, assignee_id, organisation_id) VALUES ($1, $2, $3::text::public.task_status, CURRENT_DATE + $4::int, $5, $6)`, [id(n), title, status, Number(due), who, ORG]);
    await task(11, 'Late one', 'in_progress', '-2', id(1));
    await task(12, 'Late but finished', 'completed', '-2', id(1));
    await task(13, 'Due today', 'todo', '0', id(1));
    await task(14, 'Nobody has it', 'todo', '-2', null);
    await db.exec('SET session_replication_role = DEFAULT');
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('reminds only the person with a late, open task, and only once', async () => {
    expect((await root('SELECT public.process_overdue_tasks() n'))[0].n).toBe(1);
    expect((await root('SELECT public.process_overdue_tasks() n'))[0].n).toBe(0);
    expect(await root(`SELECT user_id, title, link_url FROM public.notifications WHERE type = 'task_overdue'`))
      .toEqual([{ user_id: id(1), title: 'Overdue task: Late one', link_url: `/task/${id(11)}` }]);
  });

  it('cannot be started from the browser', async () => {
    await expect(asUser(db, id(1), () => db.query('SELECT public.process_overdue_tasks()'))).rejects.toThrow(/permission denied/);
  });
});
