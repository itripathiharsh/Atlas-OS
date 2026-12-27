import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

/** What the new joiner, their manager, other staff and HR can do on a joining checklist (071). */
const id = (n: number) => `66666666-6666-4666-8666-00000000000${n}`;
const HR = id(1), LEAD = id(2), JOINER = id(3), MATE = id(4), OTHER_MGR = id(5);
const ORG = '00000000-0000-4000-8000-000000000001';

describe('joining checklist (071)', () => {
  let db: PGlite;
  let onb = '';
  const as = (who: string, sql: string, p: unknown[] = []) => asUser(db, who, () => db.query<any>(sql, p));
  const row = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows[0];

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await seedAuthUser(db, { id: HR, email: 'hr@j.in', name: 'hr', role: 'hr' as any });
    await seedAuthUser(db, { id: LEAD, email: 'lead@j.in', name: 'lead', role: 'team_lead' as any });
    await seedAuthUser(db, { id: JOINER, email: 'new@j.in', name: 'new', role: 'intern' as any, managerId: LEAD });
    await seedAuthUser(db, { id: MATE, email: 'mate@j.in', name: 'mate', role: 'employee' as any, managerId: LEAD });
    await seedAuthUser(db, { id: OTHER_MGR, email: 'other@j.in', name: 'other', role: 'manager' as any });
    await asService(db, async () => {
      await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, 'employee_onboarding', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG]);
      onb = (await db.query<any>(`INSERT INTO public.hr_onboarding (organisation_id, user_id, start_date, status) VALUES ($1, $2, CURRENT_DATE - 5, 'in_progress') RETURNING id`, [ORG, JOINER])).rows[0].id;
      await db.query(`INSERT INTO public.hr_onboarding_items (organisation_id, onboarding_id, title, owner_role) VALUES ($1, $2, 'mine', 'employee'), ($1, $2, 'boss', 'manager'), ($1, $2, 'hr', 'hr')`, [ORG, onb]);
    });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('only the new joiner confirms the handbook', async () => {
    for (const who of [HR, LEAD, MATE]) await expect(as(who, 'SELECT public.acknowledge_onboarding_handbook($1)', [onb])).rejects.toThrow(/Only the person who is joining/);
    await as(JOINER, 'SELECT public.acknowledge_onboarding_handbook($1)', [onb]);
    expect((await row('SELECT policy_acknowledged_at AS at FROM public.hr_onboarding WHERE id = $1', [onb])).at).toBeTruthy();
  });

  it('people tick their own items', async () => {
    const item = async (t: string) => (await row('SELECT id FROM public.hr_onboarding_items WHERE onboarding_id = $1 AND title = $2', [onb, t])).id;
    const tick = async (who: string, t: string) => as(who, 'SELECT public.set_onboarding_item_done($1, TRUE)', [await item(t)]);
    await tick(JOINER, 'mine');
    await expect(tick(JOINER, 'boss')).rejects.toThrow(/someone else/);
    await expect(tick(JOINER, 'hr')).rejects.toThrow(/someone else/);
    await expect(tick(OTHER_MGR, 'boss')).rejects.toThrow(/someone else/);
    await tick(LEAD, 'boss');
    await tick(HR, 'hr');
    expect((await row('SELECT count(*)::int AS n FROM public.hr_onboarding_items WHERE onboarding_id = $1 AND completed AND completed_by IS NOT NULL', [onb])).n).toBe(3);
  });

  it('HR asks for documents once, and only the joiner and HR can open what is sent', async () => {
    await expect(as(JOINER, 'SELECT public.request_onboarding_documents($1)', [onb])).rejects.toThrow(/Only HR/);
    const ask = async (title: string | null) => (await as(HR, 'SELECT public.request_onboarding_documents($1, $2) AS n', [onb, title])).rows[0].n;
    expect([await ask(null), await ask(null), await ask('Passport'), await ask('passport')]).toEqual([6, 0, 1, 0]);
    const doc = (await as(JOINER, `SELECT id FROM public.onboarding_documents WHERE doc_type = 'pan'`)).rows[0].id;
    const path = `${ORG}/onboarding/pan.png`;
    await as(JOINER, `SELECT public.submit_onboarding_document_proof($1, '1234', 'pan.png', 'image/png', 100, $2)`, [doc, path]);
    await asService(db, () => db.exec('ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT ON storage.objects TO authenticated;'));
    await asService(db, () => db.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('atlas-files', $1, $2)`, [path, JOINER]));
    for (const [who, sees] of [[JOINER, 1], [HR, 1], [LEAD, 0], [MATE, 0], [OTHER_MGR, 0]] as const) {
      expect((await as(who, 'SELECT 1 FROM storage.objects WHERE name = $1', [path])).rows).toHaveLength(sees);
      expect((await as(who, 'SELECT public.can_open_joining_proof($1) AS ok', [path])).rows[0].ok).toBe(Boolean(sees));
    }
  });

  it('a recommendation reaches the employee only once HR applies it', async () => {
    const review = (who: string, final: boolean) => as(who, `SELECT public.submit_probation_review($1, 'note', 'extend', 30, $2)`, [onb, final]);
    const seen = async (who: string) => (await as(who, 'SELECT 1 FROM public.onboarding_probation_reviews')).rows.length;
    await expect(review(OTHER_MGR, false)).rejects.toThrow(/Only managers/);
    await expect(review(JOINER, false)).rejects.toThrow(/Only managers/);
    await review(LEAD, false);
    expect([await seen(LEAD), await seen(HR), await seen(JOINER), await seen(OTHER_MGR), await seen(MATE)]).toEqual([1, 1, 0, 0, 0]);
    await review(HR, true);
    expect(await seen(JOINER)).toBe(1);
  });
});
