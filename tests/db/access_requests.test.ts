import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `88888888-8888-4888-8888-0000000000${String(n).padStart(2, '0')}`;
const U = { owner: id(1), admin: id(2), emp: id(3) };

describe('contact page requests (088)', () => {
  let db: PGlite;
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const visitor = async (sql: string, p: unknown[] = []) => {
    await db.exec('BEGIN; SET LOCAL ROLE anon;');
    try { const r = await db.query<any>(sql, p); await db.exec('COMMIT'); return r.rows; } catch (e) { await db.exec('ROLLBACK'); throw e; }
  };
  const ask = (over: Record<string, unknown> = {}) => {
    const v = { name: 'Lena Fischer', email: 'Lena@Nordwind.example', company: 'Nordwind', country: 'Germany', size: '51-200', product: 'Atlas', message: 'We would like to use Atlas for our team.', ok: true, ...over };
    return visitor('SELECT public.request_access($1, $2, $3, $4, $5, $6, $7, $8)', [v.name, v.email, v.company, v.country, v.size, v.product, v.message, v.ok]);
  };

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [key, role] of [['owner', 'super_admin'], ['admin', 'super_admin'], ['emp', 'employee']] as Array<[keyof typeof U, string]>) await seedAuthUser(db, { id: U[key], email: `${key}@t88.in`, name: key, role } as any);
    await root('INSERT INTO public.product_owners (user_id) VALUES ($1)', [U.owner]);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('a visitor can ask, and only the product owner hears of it', async () => {
    await ask();
    expect(await as(U.owner, 'SELECT name, email, company, status FROM public.access_requests')).toEqual([{ name: 'Lena Fischer', email: 'lena@nordwind.example', company: 'Nordwind', status: 'new' }]);
    expect(await root(`SELECT user_id, title, link_url FROM public.notifications WHERE type = 'access_request'`)).toEqual([{ user_id: U.owner, title: 'Nordwind is asking for access', link_url: '/admin/access-requests' }]);
    // Another company's super admin is not the product owner.
    for (const who of [U.admin, U.emp]) {
      expect(await as(who, 'SELECT id FROM public.access_requests')).toEqual([]);
      expect(await as(who, 'SELECT public.is_product_owner() AS yes')).toEqual([{ yes: false }]);
    }
    expect(await visitor('SELECT id FROM public.access_requests').catch(() => [])).toEqual([]);
  });

  it('nobody can make themselves the product owner or change what was written', async () => {
    await expect(as(U.admin, 'INSERT INTO public.product_owners (user_id) VALUES ($1)', [U.admin])).rejects.toThrow(/permission denied|row-level security/);
    await as(U.owner, `UPDATE public.access_requests SET message = 'something else entirely'`).catch(() => {});
    const [r] = await root('SELECT id, message FROM public.access_requests');
    expect(r.message).toBe('We would like to use Atlas for our team.');
    await expect(as(U.admin, `SELECT public.set_access_request_status($1, 'signed')`, [r.id])).rejects.toThrow(/Only the owner/);
    await expect(as(U.owner, `SELECT public.set_access_request_status($1, 'whatever')`, [r.id])).rejects.toThrow(/check/);
    await as(U.owner, `SELECT public.set_access_request_status($1, 'talking')`, [r.id]);
    expect(await as(U.owner, 'SELECT status FROM public.access_requests')).toEqual([{ status: 'talking' }]);
  });

  it('refuses what is missing or wrong, in plain words', async () => {
    await expect(ask({ ok: false })).rejects.toThrow(/agreement comes first/);
    await expect(ask({ email: 'nope' })).rejects.toThrow(/email address/);
    await expect(ask({ company: ' ' })).rejects.toThrow(/company/);
    await expect(ask({ message: 'hi' })).rejects.toThrow(/what you need/);
    await expect(ask({ product: 'Something' })).rejects.toThrow(/check/);
  });

  it('stops one person from flooding it', async () => {
    await ask(); await ask();
    await expect(ask()).rejects.toThrow(/three times today/);
    await ask({ email: 'someone@else.example' });
  });
});
