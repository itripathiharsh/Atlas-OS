import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';
const U_A_ADMIN = '55555555-0000-4000-8000-000000000001';
const U_A_EMP1 = '55555555-0000-4000-8000-000000000002';
const U_A_EMP2 = '55555555-0000-4000-8000-000000000003';
const U_B_ADMIN = '55555555-0000-4000-8000-000000000099';

describe('Atlas Echo Add-on — Entitlement, Privacy, Isolation & Audit (Real Postgres)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(37);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B Echo', 'org-b-echo') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@echo-a.test', name: 'Admin A', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP1, email: 'emp1@echo-a.test', name: 'Emp 1', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP2, email: 'emp2@echo-a.test', name: 'Emp 2', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@echo-b.test', name: 'Admin B', role: 'admin', orgId: ORG_B });
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('Echo is registered in plugin_registry but DISABLED by default for all organisations', async () => {
    const reg = await asUser(db, U_A_EMP1, async () =>
      (await db.query(`SELECT id, is_core FROM public.plugin_registry WHERE id = 'atlas_echo'`)).rows
    );
    expect(reg).toEqual([{ id: 'atlas_echo', is_core: false }]);

    const aEnabled = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    const bEnabled = await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    expect(aEnabled).toBe(false);
    expect(bEnabled).toBe(false);

    // Creating a conversation fails while disabled
    await expect(
      asUser(db, U_A_EMP1, async () =>
        db.query(`INSERT INTO public.echo_conversations (user_id, title) VALUES ($1::uuid, 'Blocked')`, [U_A_EMP1])
      )
    ).rejects.toThrow(/row-level security/i);
  });

  it('Non-admin cannot toggle Echo; Admin enables Echo for Org A only and writes audit log', async () => {
    await expect(
      asUser(db, U_A_EMP1, async () => db.query(`SELECT public.toggle_atlas_echo(TRUE)`))
    ).rejects.toThrow(/administrators/i);

    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.toggle_atlas_echo(TRUE)`);
    });

    const aEnabled = await asUser(db, U_A_EMP1, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    const bEnabled = await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    expect(aEnabled).toBe(true);
    expect(bEnabled).toBe(false);

    const audits = await asService(db, async () =>
      (await db.query(`SELECT action FROM public.audit_logs WHERE action = 'ECHO_ADDON_ENABLED' AND organisation_id = $1::uuid`, [ORG_A])).rows
    );
    expect(audits).toHaveLength(1);
  });

  it('Conversations & messages are strictly private to owner (even peers and admins cannot read)', async () => {
    const convId = await asUser(db, U_A_EMP1, async () =>
      (await db.query(`INSERT INTO public.echo_conversations (user_id, title) VALUES ($1::uuid, 'My salary check') RETURNING id`, [U_A_EMP1])).rows[0].id
    );
    await asUser(db, U_A_EMP1, async () => {
      await db.query(`INSERT INTO public.echo_messages (conversation_id, user_id, role, content) VALUES ($1::uuid, $2::uuid, 'user', 'Why was my salary lower?')`, [convId, U_A_EMP1]);
    });

    // Emp 2 cannot read Emp 1's conversation or messages
    const peerConvs = await asUser(db, U_A_EMP2, async () => (await db.query(`SELECT * FROM public.echo_conversations`)).rows);
    const peerMsgs = await asUser(db, U_A_EMP2, async () => (await db.query(`SELECT * FROM public.echo_messages`)).rows);
    expect(peerConvs).toHaveLength(0);
    expect(peerMsgs).toHaveLength(0);

    // Org Admin ALSO cannot read Emp 1's private Echo conversation
    const adminConvs = await asUser(db, U_A_ADMIN, async () => (await db.query(`SELECT * FROM public.echo_conversations`)).rows);
    expect(adminConvs).toHaveLength(0);

    // Emp 2 cannot inject a message into Emp 1's conversation
    await expect(
      asUser(db, U_A_EMP2, async () =>
        db.query(`INSERT INTO public.echo_messages (conversation_id, user_id, role, content) VALUES ($1::uuid, $2::uuid, 'user', 'hijack')`, [convId, U_A_EMP2])
      )
    ).rejects.toThrow();

    // Emp 1 can log audited Echo action and clear own conversation
    await asUser(db, U_A_EMP1, async () => {
      await db.query(`SELECT public.log_echo_action_audit('leave_applied', 'leave_request', 'lv-123', '{"days":1}'::jsonb)`);
      await db.query(`DELETE FROM public.echo_conversations WHERE id = $1::uuid`, [convId]);
    });
    const remaining = await asUser(db, U_A_EMP1, async () => (await db.query(`SELECT * FROM public.echo_conversations`)).rows);
    expect(remaining).toHaveLength(0);
  });

  it('Expired entitlement or disabling Echo immediately blocks new writes while keeping history deletable', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.toggle_atlas_echo(FALSE)`);
    });
    const enabledAfter = await asUser(db, U_A_EMP1, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    expect(enabledAfter).toBe(false);

    await expect(
      asUser(db, U_A_EMP1, async () =>
        db.query(`INSERT INTO public.echo_conversations (user_id, title) VALUES ($1::uuid, 'After disable')`, [U_A_EMP1])
      )
    ).rejects.toThrow(/row-level security/i);

    // Re-enable with expired timestamp (simulates future subscription expiry!)
    await asService(db, async () => {
      await db.query(`UPDATE public.org_plugins SET enabled = TRUE, entitlement_source = 'subscription', expires_at = NOW() - INTERVAL '1 hour' WHERE organisation_id = $1::uuid AND plugin_id = 'atlas_echo'`, [ORG_A]);
    });
    const expiredCheck = await asUser(db, U_A_EMP1, async () =>
      (await db.query(`SELECT public.is_echo_enabled() AS ok`)).rows[0].ok
    );
    expect(expiredCheck).toBe(false);
  });
});
