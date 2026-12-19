import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';
const U_ADMIN = '44444444-0000-4000-8000-000000000001';
const U_HR = '44444444-0000-4000-8000-000000000002';
const U_EMP = '44444444-0000-4000-8000-000000000003';
const U_B_EMP = '44444444-0000-4000-8000-000000000099';

describe('Phase 4 — Helpdesk, Standalone Tasks, Plugin Registry, API Keys, Webhooks & DPDP (Real Postgres)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(36);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B', 'org-b-p4') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
      await seedAuthUser(db, { id: U_ADMIN, email: 'admin@p4.test', name: 'Admin', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_HR, email: 'hr@p4.test', name: 'HR', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_EMP, email: 'emp@p4.test', name: 'Emp', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_B_EMP, email: 'b@p4.test', name: 'OrgB Emp', role: 'employee', orgId: ORG_B });
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('HLP-11.1: HR ticket auto-generates ticket_code & SLA due_at, hides internal HR comments from employee', async () => {
    const req = await asUser(db, U_EMP, async () =>
      (await db.query(
        `INSERT INTO public.hr_requests (requester_id, ticket_code, subject, description, priority)
         VALUES ($1::uuid, '', 'Need Salary Certificate', 'For home loan', 'high') RETURNING id, ticket_code, due_at`,
        [U_EMP]
      )).rows[0]
    );
    expect(req.ticket_code).toMatch(/^HRQ-\d{4}$/);
    expect(req.due_at).toBeTruthy();

    await asUser(db, U_HR, async () => {
      await db.query(`INSERT INTO public.hr_request_comments (request_id, author_id, body, is_internal) VALUES ($1::uuid, $2::uuid, 'Internal HR note', TRUE)`, [req.id, U_HR]);
      await db.query(`INSERT INTO public.hr_request_comments (request_id, author_id, body, is_internal) VALUES ($1::uuid, $2::uuid, 'Preparing PDF', FALSE)`, [req.id, U_HR]);
    });

    const empComments = await asUser(db, U_EMP, async () =>
      (await db.query(`SELECT body FROM public.hr_request_comments WHERE request_id = $1::uuid`, [req.id])).rows
    );
    expect(empComments).toHaveLength(1);
    expect(empComments[0].body).toBe('Preparing PDF');
  });

  it('WFL-10.3-01: Standalone HR tasks without project_id are allowed', async () => {
    const id = await asUser(db, U_HR, async () =>
      (await db.query(`INSERT INTO public.tasks (project_id, assignee_id, title, priority, status, due_date) VALUES (NULL, $1::uuid, 'Complete BGV', 'high', 'todo', CURRENT_DATE) RETURNING id`, [U_EMP])).rows[0].id
    );
    expect(id).toBeTruthy();
  });

  it('MTN-19.1-03: plugin_registry lists catalog and org_plugins stays tenant-isolated', async () => {
    const reg = await asUser(db, U_ADMIN, async () => (await db.query(`SELECT id FROM public.plugin_registry`)).rows);
    expect(reg.length).toBeGreaterThanOrEqual(12);
    await asUser(db, U_ADMIN, async () => {
      await db.query(`INSERT INTO public.org_plugins (plugin_id, enabled) VALUES ('leadwise', TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`);
    });
    const orgBSees = await asUser(db, U_B_EMP, async () => (await db.query(`SELECT * FROM public.org_plugins`)).rows);
    expect(orgBSees).toHaveLength(0);
  });

  it('INT-18.1-02/03: api_keys & webhook_deliveries restrict access to admins only', async () => {
    await expect(
      asUser(db, U_EMP, async () =>
        db.query(`INSERT INTO public.api_keys (name, key_prefix, key_hash) VALUES ('rogue', 'atl_bad', 'deadbeef')`)
      )
    ).rejects.toThrow();

    await expect(
      asUser(db, U_EMP, async () =>
        db.query(`INSERT INTO public.webhook_deliveries (subscription_id, event_type) VALUES ('00000000-0000-0000-0000-000000000000', 'x')`)
      )
    ).rejects.toThrow(/permission denied/i);
  });

  it('NFR-22.1-06: DSAR request scoped to requester and org', async () => {
    await asUser(db, U_EMP, async () => {
      await db.query(`INSERT INTO public.dsar_requests (user_id, request_type, notes) VALUES ($1::uuid, 'export', 'DPDP copy')`, [U_EMP]);
    });
    const orgBSees = await asUser(db, U_B_EMP, async () => (await db.query(`SELECT * FROM public.dsar_requests`)).rows);
    expect(orgBSees).toHaveLength(0);
    const adminSees = await asUser(db, U_ADMIN, async () => (await db.query(`SELECT * FROM public.dsar_requests`)).rows);
    expect(adminSees).toHaveLength(1);
  });
});
