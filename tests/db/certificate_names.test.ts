import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `77777777-7777-4777-8777-00000000000${n}`;
const HR = id(1), ANYA = id(2), RAVI = id(3);
const ORG = '00000000-0000-4000-8000-000000000001';

/** A certificate keeps the names from the day it was given (072). */
describe('certificate names (072)', () => {
  let db: PGlite;
  let lesson = '';
  const as = (who: string, sql: string, p: unknown[] = []) => asUser(db, who, () => db.query<any>(sql, p));
  const certs = async (who: string) => (await as(who, 'SELECT public.get_lms_dashboard() AS d')).rows[0].d.my_certificates as any[];

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: HR, email: 'hr@c.in', name: 'Hema HR', role: 'hr' as any });
    await seedAuthUser(db, { id: ANYA, email: 'a@c.in', name: 'Anya Rao', role: 'employee' as any });
    await seedAuthUser(db, { id: RAVI, email: 'r@c.in', name: 'Ravi Das', role: 'employee' as any });
    await asService(db, async () => {
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'atlas_learn', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
      await db.query(`UPDATE public.organisations SET name = 'Sahyadri Cloud Pvt. Ltd.' WHERE id = $1`, [ORG]);
      const c = (await db.query<any>(`INSERT INTO public.lms_courses (organisation_id, title, category, status) VALUES ($1, 'Fire safety', 'Company', 'published') RETURNING id`, [ORG])).rows[0].id;
      lesson = (await db.query<any>(`INSERT INTO public.lms_lessons (organisation_id, course_id, title, content_type, content_body) VALUES ($1, $2, 'Exits', 'text', 'x') RETURNING id`, [ORG, c])).rows[0].id;
    });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('is stamped with the person and the company, and later renames do not change it', async () => {
    await as(ANYA, 'SELECT public.complete_lms_lesson($1)', [lesson]);
    await asService(db, async () => {
      await db.query(`UPDATE public.organisations SET name = 'New Name Ltd.' WHERE id = $1`, [ORG]);
      await db.query(`UPDATE public.profiles SET name = 'Anya Rao Mehta' WHERE id = $1`, [ANYA]);
    });
    expect((await certs(ANYA))[0]).toMatchObject({ recipient_name: 'Anya Rao', company_name: 'Sahyadri Cloud Pvt. Ltd.', course_title: 'Fire safety', user_id: ANYA });
  });

  it('is dated in the company\'s own time zone', async () => {
    const zone = async (tz: string) => {
      await asService(db, async () => {
        await db.query('DELETE FROM public.lms_certificates WHERE user_id = $1', [RAVI]);
        await db.query('UPDATE public.organisations SET timezone = $2 WHERE id = $1', [ORG, tz]);
        await db.query(`INSERT INTO public.lms_certificates (organisation_id, course_id, user_id, certificate_code, course_title) SELECT organisation_id, course_id, $1, 'T-1', course_title FROM public.lms_certificates LIMIT 1`, [RAVI]);
      });
      return (await asService(db, () => db.query<any>(`SELECT issued_at = (NOW() AT TIME ZONE $2)::date AS ok, issued_at::text AS d FROM public.lms_certificates WHERE user_id = $1`, [RAVI, tz]))).rows[0];
    };
    // These two places are never on the same date.
    const [east, west] = [await zone('Pacific/Kiritimati'), await zone('Pacific/Pago_Pago')];
    expect([east.ok, west.ok]).toEqual([true, true]);
    expect(east.d > west.d).toBe(true);
    await asService(db, () => db.query('DELETE FROM public.lms_certificates WHERE user_id = $1', [RAVI]));
  });

  it('people see their own, HR sees everyone, and nobody can edit one', async () => {
    expect(await certs(RAVI)).toHaveLength(0);
    expect(await certs(HR)).toHaveLength(1);
    await expect(as(ANYA, `UPDATE public.lms_certificates SET recipient_name = 'Someone else'`)).rejects.toThrow(/permission denied/);
  });
});
