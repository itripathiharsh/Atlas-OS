import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `84848484-8484-4848-8484-0000000000${String(n).padStart(2, '0')}`;
const U = { ceo: id(1), mgr: id(2), mgr2: id(3), hr: id(4), emp: id(5), guest: id(6) };

describe('partner stages, requirements and comments (084)', () => {
  let db: PGlite;
  let cloud = '', insurer = '';
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const ask = (who: string, partner: string, title = 'Export to CSV', kind = 'change', by = who) => as(who, 'INSERT INTO public.partner_requirements (partner_id, title, kind, created_by) VALUES ($1, $2, $3, $4) RETURNING id', [partner, title, kind, by]);
  const say = (who: string, partner: string, body = 'Hello', by = who, kind = 'comment') => as(who, 'INSERT INTO public.partner_comments (partner_id, body, author_id, kind) VALUES ($1, $2, $3, $4) RETURNING id', [partner, body, by, kind]);
  const news = async (who: string) => (await root(`SELECT title, link_url FROM public.notifications WHERE user_id = $1 AND type = 'partner' ORDER BY created_at, title`, [who]));

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [key, role] of [['ceo', 'ceo'], ['mgr', 'manager'], ['mgr2', 'manager'], ['hr', 'hr'], ['emp', 'employee'], ['guest', 'guest']] as Array<[keyof typeof U, string]>) await seedAuthUser(db, { id: U[key], email: `${key}@t84.in`, name: key, role } as any);
    const partner = async (name: string, owner: string, stage: string) => (await root('INSERT INTO public.partners (name, owner_id, stage) VALUES ($1, $2, $3) RETURNING id', [name, owner, stage]))[0].id;
    cloud = await partner('Cloud', U.mgr, 'Negotiation');
    insurer = await partner('Insurer', U.hr, 'Proposal');
    await root(`INSERT INTO public.partner_contacts (partner_id, name, role, email) VALUES ($1, 'G', 'Contact', 'guest@t84.in')`, [cloud]);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('knows six stages', async () => {
    for (const old of ['Contacted', 'Meeting', 'Declined']) await expect(root('UPDATE public.partners SET stage = $1 WHERE id = $2', [old, cloud])).rejects.toThrow(/six_stages/);
    await expect(root(`UPDATE public.partners SET stage = 'Conversation' WHERE id = $1`, [cloud])).rejects.toThrow(/invalid input/);
  });

  it('writes a line and tells the owner when a partner moves', async () => {
    await as(U.ceo, `UPDATE public.partners SET stage = 'Active' WHERE id = $1`, [cloud]);
    expect(await as(U.mgr, `SELECT kind, body, author_id FROM public.partner_comments WHERE partner_id = $1`, [cloud])).toEqual([{ kind: 'stage', body: 'Moved from Negotiation to Active', author_id: U.ceo }]);
    expect(await news(U.mgr)).toEqual([{ title: 'Cloud moved to Active', link_url: `/partner/${cloud}` }]);
  });

  it('keeps a reason only while the partnership is over', async () => {
    const stage = (s: string, why: string | null) => as(U.mgr2, 'UPDATE public.partners SET stage = $1, ended_reason = $2 WHERE id = $3 RETURNING ended_reason', [s, why, insurer]);
    expect((await stage('Ended', 'Too costly'))[0].ended_reason).toBe('Too costly');
    expect((await as(U.ceo, `SELECT body FROM public.partner_comments WHERE partner_id = $1`, [insurer]))[0].body).toBe('Moved from Proposal to Ended. Too costly');
    expect((await stage('Proposal', 'Too costly'))[0].ended_reason).toBeNull();
    // HR looks after it but has no Partnerships page, so there is no message that leads nowhere.
    expect(await news(U.hr)).toEqual([]);
  });

  it('managers add requirements and changes, and only in their own name', async () => {
    const [r] = await ask(U.mgr2, cloud);
    await expect(ask(U.mgr2, cloud, 'X', 'change', U.mgr)).rejects.toThrow(/row-level security/);
    await expect(ask(U.mgr2, cloud, '   ')).rejects.toThrow(/check/);
    const [after] = await as(U.mgr, `UPDATE public.partner_requirements SET status = 'agreed', partner_id = $1, created_by = $2 WHERE id = $3 RETURNING status, partner_id, created_by`, [insurer, U.mgr, r.id]);
    expect(after).toEqual({ status: 'agreed', partner_id: cloud, created_by: U.mgr2 });
    expect((await news(U.mgr)).map((n) => n.title)).toContain('New technical change for Cloud');
  });

  it('nobody writes as somebody else, invents a stage line, or changes a comment', async () => {
    const [c] = await say(U.mgr2, cloud);
    await expect(say(U.mgr2, cloud, 'x', U.mgr)).rejects.toThrow(/row-level security/);
    await expect(say(U.mgr2, cloud, 'x', U.mgr2, 'stage')).rejects.toThrow(/row-level security/);
    expect(await as(U.mgr2, `UPDATE public.partner_comments SET body = 'y' WHERE id = $1 RETURNING id`, [c.id])).toHaveLength(0);
    expect(await as(U.mgr, 'DELETE FROM public.partner_comments WHERE id = $1 RETURNING id', [c.id])).toHaveLength(0);
    expect(await as(U.mgr2, 'DELETE FROM public.partner_comments WHERE partner_id = $1 RETURNING id', [cloud])).toEqual([{ id: c.id }]);
  });

  it('employees see nothing, and neither does the partner', async () => {
    await say(U.mgr, cloud, 'They will accept 8%');
    for (const who of [U.emp, U.guest]) {
      expect(await as(who, 'SELECT id FROM public.partner_comments')).toEqual([]);
      expect(await as(who, 'SELECT id FROM public.partner_requirements')).toEqual([]);
      await expect(ask(who, cloud)).rejects.toThrow(/row-level security/);
      await expect(say(who, cloud)).rejects.toThrow(/row-level security/);
    }
    // The person who looks after a partner sees that one only.
    expect((await as(U.hr, 'SELECT DISTINCT partner_id FROM public.partner_comments')).map((r) => r.partner_id)).toEqual([insurer]);
  });

  it('tells a new owner', async () => {
    await as(U.mgr, `UPDATE public.partners SET owner_id = $1 WHERE id = $2`, [U.mgr2, cloud]);
    expect((await news(U.mgr2)).map((n) => n.title)).toEqual(['You now look after Cloud']);
  });
});
