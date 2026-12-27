import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

/** Who sees and who may add each kind of calendar event (070). */
const id = (n: number) => `55555555-5555-4555-8555-00000000000${n}`;
const PEOPLE = { admin: id(1), hr: id(2), ceo: id(3), manager: id(4), finance: id(5), mate: id(6), intern: id(7), guest: id(8) };
type Who = keyof typeof PEOPLE;

describe('calendar events are seen by the people they are for (070)', () => {
  let db: PGlite;
  let project = '';
  const add = (who: Who, title: string, type: string, pid: string | null = null) =>
    asUser(db, PEOPLE[who], () => db.query(`INSERT INTO public.calendar_events (title, event_type, start_date, owner_id, project_id) VALUES ($1, $2::public.calendar_event_type, CURRENT_DATE, $3, $4)`, [title, type, PEOPLE[who], pid]));
  const seenBy = async (title: string) => {
    const out: Who[] = [];
    for (const who of Object.keys(PEOPLE) as Who[]) {
      const r = await asUser(db, PEOPLE[who], () => db.query('SELECT 1 FROM public.calendar_events WHERE title = $1', [title]));
      if (r.rows.length) out.push(who);
    }
    return out.sort();
  };

  beforeAll(async () => {
    db = await createAtlasTestDb();
    const roles: Record<Who, string> = { admin: 'admin', hr: 'hr', ceo: 'ceo', manager: 'manager', finance: 'employee', mate: 'employee', intern: 'intern', guest: 'guest' };
    for (const who of Object.keys(PEOPLE) as Who[]) await seedAuthUser(db, { id: PEOPLE[who], email: `${who}@t.in`, name: who, role: roles[who] as any });
    await asService(db, async () => {
      project = (await db.query<any>(`INSERT INTO public.projects (name, category, description, owner_id, deadline) VALUES ('Engine', 'engineering', 'x', $1, CURRENT_DATE + 30) RETURNING id`, [PEOPLE.manager])).rows[0].id;
      await db.query('INSERT INTO public.project_members (project_id, user_id) VALUES ($1, $2)', [project, PEOPLE.mate]);
      await db.query(`INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id)
        SELECT r.organisation_id, $1, r.id FROM public.roles r JOIN public.role_permissions rp ON rp.role_id = r.id
        WHERE r.code LIKE 'finance%' AND rp.permission_code = 'payroll.process' AND r.organisation_id = '00000000-0000-4000-8000-000000000001' LIMIT 1`, [PEOPLE.finance]);
    });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('keeps a personal event to its owner, even from admins', async () => {
    await add('mate', 'Doctor', 'personal');
    expect(await seenBy('Doctor')).toEqual(['mate']);
  });

  it('shows a company event to all staff, and only HR, admins and the CEO can add one', async () => {
    await add('hr', 'Diwali', 'company');
    expect(await seenBy('Diwali')).toEqual(['admin', 'ceo', 'finance', 'hr', 'intern', 'manager', 'mate']);
    await add('ceo', 'Town hall', 'company');
    await add('admin', 'Fire drill', 'company');
    for (const who of ['manager', 'finance', 'mate', 'intern', 'guest'] as Who[]) await expect(add(who, 'Fake', 'company')).rejects.toThrow(/row-level security/);
  });

  it('shows a project deadline to that project', async () => {
    await add('mate', 'Engine freeze', 'deadline', project);
    expect(await seenBy('Engine freeze')).toEqual(['admin', 'ceo', 'manager', 'mate']);
    await expect(add('intern', 'Not my project', 'deadline', project)).rejects.toThrow(/row-level security/);
  });

  it('keeps a payroll date to HR and finance', async () => {
    await add('finance', 'Payroll lock', 'deadline');
    expect(await seenBy('Payroll lock')).toEqual(['admin', 'ceo', 'finance', 'hr']);
    for (const who of ['manager', 'mate', 'intern'] as Who[]) await expect(add(who, 'Fake lock', 'deadline')).rejects.toThrow(/row-level security/);
  });

  it('a personal event cannot be turned into a company one', async () => {
    await expect(asUser(db, PEOPLE.mate, () => db.query(`UPDATE public.calendar_events SET event_type = 'company' WHERE title = 'Doctor'`))).rejects.toThrow(/row-level security/);
    await asUser(db, PEOPLE.mate, () => db.query(`UPDATE public.calendar_events SET title = 'Dentist' WHERE title = 'Doctor'`));
    expect(await seenBy('Dentist')).toEqual(['mate']);
  });
});
