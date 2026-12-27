import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-0000000000b9';
const id = (n: number) => `89898989-8989-4989-8989-0000000000${String(n).padStart(2, '0')}`;
const U = { owner: id(1), admin: id(2), emp: id(3), other: id(4), bAdmin: id(5) };

describe('keys and maximums of Atlas Echo (089)', () => {
  let db: PGlite;
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const access = async (who: string) => (await root('SELECT public.echo_access($1) AS a', [who]))[0].a;
  const use = (who: string, tokens: number, own = false, kind = 'chat', conv: string | null = null) => root(`SELECT public.echo_record_use($1, $2, $3, 1, 0, 0, $4, 0, 'm', $5)`, [who, kind, conv, tokens, own]);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    await root(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Second Co', 'second-co')`, [ORG_B]);
    const people: Array<[keyof typeof U, string, string]> = [['owner', 'super_admin', ORG], ['admin', 'admin', ORG], ['emp', 'employee', ORG], ['other', 'employee', ORG], ['bAdmin', 'super_admin', ORG_B]];
    for (const [key, role, orgId] of people) await seedAuthUser(db, { id: U[key], email: `${key}@t89.in`, name: key, role, orgId } as any);
    await root('INSERT INTO public.product_owners (user_id) VALUES ($1)', [U.owner]);
    await as(U.admin, 'SELECT public.toggle_atlas_echo(TRUE)');
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('nobody can read a key or call the server functions from the browser', async () => {
    await root(`SELECT public.echo_save_key($1, 'v1.secret', 'WXYZ')`, [U.admin]);
    for (const who of [U.owner, U.admin, U.emp]) {
      for (const table of ['echo_company_keys', 'echo_maximums']) expect(await as(who, `SELECT * FROM public.${table}`).catch(() => [])).toEqual([]);
      for (const sql of [`SELECT public.echo_access('${U.admin}')`, `SELECT public.echo_save_key('${U.admin}', 'x', 'abcd')`, `SELECT public.echo_remove_key('${U.admin}')`,
        `SELECT public.echo_record_use('${U.admin}', 'chat', NULL, 1, 0, 0, 5, 0, 'm', FALSE)`]) await expect(as(who, sql), sql).rejects.toThrow(/permission denied/);
    }
    const log = await root(`SELECT details FROM public.audit_logs WHERE action = 'ECHO_KEY_SAVED'`);
    expect(log).toEqual([{ details: { last4: 'WXYZ' } }]);
  });

  it('only an admin can save or remove, and only for their own company', async () => {
    await expect(root(`SELECT public.echo_save_key($1, 'x', 'abcd')`, [U.emp])).rejects.toThrow(/Only an admin/);
    await expect(root('SELECT public.echo_remove_key($1)', [U.emp])).rejects.toThrow(/Only an admin/);
    expect((await access(U.emp)).key.last4).toBe('WXYZ');
    expect((await access(U.bAdmin)).key).toBeNull();
    await root('SELECT public.echo_remove_key($1)', [U.bAdmin]);
    expect((await access(U.admin)).key.last4).toBe('WXYZ');
  });

  it('tells the admins once when Groq refuses the key, and forgets it when a new one is saved', async () => {
    const told = async () => (await root(`SELECT count(*)::int AS c FROM public.notifications WHERE title LIKE 'Atlas Echo needs%'`))[0].c;
    await root(`SELECT public.echo_key_refused($1, 'v1.an-older-key')`, [ORG]);
    expect(await told()).toBe(0);
    await root(`SELECT public.echo_key_refused($1, 'v1.secret')`, [ORG]);
    await root(`SELECT public.echo_key_refused($1, 'v1.secret')`, [ORG]);
    expect(await told()).toBe(2);
    expect((await access(U.admin)).key.refused_at).not.toBeNull();
    await root(`SELECT public.echo_save_key($1, 'v1.new', '9999')`, [U.admin]);
    expect((await access(U.admin)).key).toMatchObject({ last4: '9999', refused_at: null });
  });

  it('counts the whole company, and the own key separately', async () => {
    await use(U.emp, 100); await use(U.other, 50); await use(U.admin, 1000, true); await use(U.emp, 7, false, 'error');
    await use(U.emp, 3, false, 'chat', '99999999-9999-4999-8999-999999999999');
    await use(U.emp, -500);
    const a = await access(U.emp);
    expect(a.used_owner_key).toEqual({ today_tokens: 160, month_chats: 4 });
    expect(a.used_own_key).toEqual({ today_tokens: 1000, month_chats: 1 });
    expect((await access(U.bAdmin)).used_owner_key).toEqual({ today_tokens: 0, month_chats: 0 });
  });

  it('people cannot write their own usage, only what they confirmed', async () => {
    await as(U.emp, `INSERT INTO public.echo_usage_events (user_id, event_kind) VALUES ($1, 'action_confirmed')`, [U.emp]);
    for (const [cols, vals] of [['event_kind', `'chat'`], ['event_kind, tokens_used', `'action_confirmed', -900`], ['event_kind, own_key', `'tool_call', TRUE`]]) {
      await expect(as(U.emp, `INSERT INTO public.echo_usage_events (user_id, ${cols}) VALUES ('${U.emp}', ${vals})`)).rejects.toThrow(/row-level security/);
    }
    await as(U.admin, 'DELETE FROM public.echo_usage_events').catch(() => {});
    expect((await access(U.emp)).used_owner_key.month_chats).toBe(4);
  });

  it('only the owner of Atlas sets the maximum', async () => {
    for (const who of [U.admin, U.bAdmin, U.emp]) {
      await expect(as(who, 'SELECT * FROM public.echo_companies()')).rejects.toThrow(/Only the owner/);
      await expect(as(who, 'SELECT public.echo_set_maximum($1, TRUE, 999999, 999999)', [ORG])).rejects.toThrow(/Only the owner/);
    }
    await as(U.owner, 'SELECT public.echo_set_maximum($1, FALSE, 10, 20)', [ORG_B]);
    expect((await access(U.bAdmin)).maximum).toEqual({ included: false, daily_tokens: 10, monthly_chats: 20 });
    expect((await access(U.admin)).maximum).toEqual({ included: true, daily_tokens: 250000, monthly_chats: 5000 });
    const list = await as(U.owner, 'SELECT * FROM public.echo_companies()');
    expect(list.find((c) => c.id === ORG)).toMatchObject({ echo_on: true, own_key: true, used: { today_tokens: 160, month_chats: 4 } });
    await expect(as(U.owner, 'SELECT public.echo_set_maximum($1, TRUE, -1, 20)', [ORG])).rejects.toThrow(/check/);
  });
});
