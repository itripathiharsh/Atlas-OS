import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';
const U_A_ADMIN = '66666666-0000-4000-8000-000000000001';
const U_A_EMP = '66666666-0000-4000-8000-000000000005';
const U_B_ADMIN = '66666666-0000-4000-8000-000000000099';

const ACTIVE_ADDONS = [
  'atlas_echo', 'duedate', 'hirewise',
  'pulse', 'deskly', 'standup', 'atlas_learn', 'atlas_insights',
];

describe('Central Add-on Management (Real Postgres 001..041)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(41);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B Addons', 'org-b-addons') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@addon-a.test', name: 'Admin A', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP, email: 'emp@addon-a.test', name: 'Emp A', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@addon-b.test', name: 'Admin B', role: 'admin', orgId: ORG_B });
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('registers all active add-ons, confirms Atlas Flow is removed, and toggles each independently per org with audit logs', async () => {
    const cat = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.get_org_addons_catalog() AS c`)).rows[0].c
    );
    const ids = cat.map((x: any) => x.id);
    expect(ids).not.toContain('atlas_flow');

    for (const id of ACTIVE_ADDONS) {
      expect(ids).toContain(id);
      const row = cat.find((x: any) => x.id === id);
      expect(row.runtime_access).toBe(false);
    }

    // Confirm Atlas Flow tables are gone while Core workflow tables remain intact
    const flowTables = await asService(db, async () =>
      (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'flow_%'`)).rows
    );
    expect(flowTables).toHaveLength(0);
    const coreTables = await asService(db, async () =>
      (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_definitions'`)).rows
    );
    expect(coreTables).toHaveLength(1);

    // Non-admin blocked
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.set_addon_enabled('pulse', TRUE)`))
    ).rejects.toThrow(/administrators/i);

    // Independently toggle every add-on on & off
    for (const id of ACTIVE_ADDONS) {
      await asUser(db, U_A_ADMIN, async () => {
        await db.query(`SELECT public.set_addon_enabled($1, TRUE)`, [id]);
      });
      const snapshot = await asUser(db, U_A_ADMIN, async () =>
        (await db.query(`SELECT public.get_org_addons_catalog() AS c`)).rows[0].c
      );
      const activeIds = snapshot.filter((x: any) => x.runtime_access).map((x: any) => x.id);
      expect(activeIds).toEqual([id]);

      const bEnabled = await asUser(db, U_B_ADMIN, async () =>
        (await db.query(`SELECT public.is_addon_enabled($1) AS ok`, [id])).rows[0].ok
      );
      expect(bEnabled).toBe(false);

      await asUser(db, U_A_ADMIN, async () => {
        await db.query(`SELECT public.set_addon_enabled($1, FALSE)`, [id]);
      });
    }

    const audits = await asService(db, async () =>
      (await db.query(`SELECT count(*)::int AS c FROM public.audit_logs WHERE organisation_id = $1::uuid AND action IN ('ADDON_ENABLED', 'ADDON_DISABLED')`, [ORG_A])).rows[0].c
    );
    expect(audits).toBe(ACTIVE_ADDONS.length * 2);
  });
});
