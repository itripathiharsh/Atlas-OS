import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';

const U_A_ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001';
const U_A_MGR = 'aaaaaaaa-0000-4000-8000-000000000002';
const U_A_EMP = 'aaaaaaaa-0000-4000-8000-000000000003';
const U_A_FIN = 'aaaaaaaa-0000-4000-8000-000000000004';
const U_A_DELEGATE = 'aaaaaaaa-0000-4000-8000-000000000005';
const U_B_ADMIN = 'bbbbbbbb-0000-4000-8000-000000000001';
const U_B_EMP = 'bbbbbbbb-0000-4000-8000-000000000002';

describe('Phase 1 — Multi-tenancy, Org Structure, RBAC, Workflow & Outbox (Real Postgres)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(33);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug, country, currency) VALUES ($1, 'Acme India', 'acme-in', 'IN', 'INR') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
      await db.query(`SELECT public.seed_org_defaults($1::uuid)`, [ORG_B]);

      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@orga.test', name: 'Org A Admin', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_MGR, email: 'mgr@orga.test', name: 'Org A Manager', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP, email: 'emp@orga.test', name: 'Org A Employee', role: 'employee', managerId: U_A_MGR, orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_FIN, email: 'fin@orga.test', name: 'Org A Finance', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_DELEGATE, email: 'del@orga.test', name: 'Org A Delegate', role: 'manager', orgId: ORG_A });

      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@orgb.test', name: 'Org B Admin', role: 'admin', orgId: ORG_B });
      await seedAuthUser(db, { id: U_B_EMP, email: 'emp@orgb.test', name: 'Org B Employee', role: 'employee', orgId: ORG_B });

      // Seed roles for Org A users
      await db.query(`SELECT public.seed_org_defaults($1::uuid)`, [ORG_A]);
      await db.query(`SELECT public.seed_org_defaults($1::uuid)`, [ORG_B]);

      // Assign finance_admin role explicitly to U_A_FIN
      await db.query(
        `INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id, scope_type)
         SELECT $1::uuid, $2::uuid, r.id, 'org' FROM public.roles r WHERE r.organisation_id = $1::uuid AND r.code = 'finance_admin'`,
        [ORG_A, U_A_FIN]
      );
      // Seed Org B data that Org A MUST NEVER read
      await db.query(
        `INSERT INTO public.departments (id, name, organisation_id) VALUES ('22222222-2222-4222-8222-222222222222', 'Secret Org B Dept', $1::uuid)`,
        [ORG_B]
      );
      await db.query(
        `INSERT INTO public.payroll_runs (period, pay_date, employees_count, gross_total, tax_total, net_total, status, organisation_id)
         VALUES ('Dec 2026', '2026-12-31', 5, 500000, 50000, 450000, 'draft', $1::uuid)`,
        [ORG_B]
      );
      await db.query(
        `INSERT INTO public.payroll_runs (period, pay_date, employees_count, gross_total, tax_total, net_total, status, organisation_id)
         VALUES ('Dec 2026', '2026-12-31', 3, 300000, 30000, 270000, 'draft', $1::uuid)`,
        [ORG_A]
      );
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('MTN-19.1-01: Org A admin cannot see Org B profiles, departments, or payroll runs (even same period)', async () => {
    const profs = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT id, email FROM public.profiles`)).rows
    );
    expect(profs.some((p: any) => p.email.endsWith('@orgb.test'))).toBe(false);
    expect(profs.length).toBeGreaterThanOrEqual(5);

    const depts = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT name FROM public.departments`)).rows
    );
    expect(depts.some((d: any) => d.name === 'Secret Org B Dept')).toBe(false);

    const runs = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT gross_total FROM public.payroll_runs`)).rows
    );
    expect(runs).toHaveLength(1);
    expect(Number(runs[0].gross_total)).toBe(300000);
  });

  it('MTN-19.1-04: Spoofed org_id JWT claim is rejected if caller lacks org_memberships', async () => {
    const rows = await asUser(
      db,
      U_A_ADMIN,
      async () => (await db.query(`SELECT name FROM public.departments WHERE name = 'Secret Org B Dept'`)).rows,
      ORG_B
    );
    expect(rows).toHaveLength(0);
  });

  it('MTN-19.1-01: Org A user cannot insert into Org B', async () => {
    await expect(
      asUser(db, U_A_ADMIN, async () => {
        await db.query(`INSERT INTO public.departments (name, organisation_id) VALUES ('Injected', $1::uuid)`, [ORG_B]);
      })
    ).rejects.toThrow();
  });

  it('MTN-19.1-01: Profile organisation_id cannot be mutated by clients', async () => {
    await expect(
      asUser(db, U_A_ADMIN, async () => {
        await db.query(`UPDATE public.profiles SET organisation_id = $1::uuid WHERE id = $2::uuid`, [ORG_B, U_A_EMP]);
      })
    ).rejects.toThrow(/organisation/i);
  });

  it('ORG-2.6-02: Recursive reporting subtree returns direct and indirect reports scoped to org', async () => {
    const res = await asUser(db, U_A_MGR, async () =>
      (await db.query(`SELECT user_id, depth FROM public.get_reporting_subtree($1::uuid) ORDER BY depth`, [U_A_MGR])).rows
    );
    expect(res.map((r: any) => r.user_id)).toEqual([U_A_MGR, U_A_EMP]);
  });

  it('ORG-2.2/2.3/2.5: Legal entity, branch, grade, designation, position CRUD works and stays tenant-isolated', async () => {
    const entityId = await asUser(db, U_A_ADMIN, async () => {
      const r = await db.query(
        `INSERT INTO public.legal_entities (name, legal_name, code, cin, state, currency) VALUES ('Atlas HQ', 'Atlas HQ Pvt Ltd', 'IN-HQ', 'U72900KA2024PTC000001', 'KA', 'INR') RETURNING id`
      );
      return r.rows[0].id;
    });
    expect(entityId).toBeTruthy();

    await asUser(db, U_A_ADMIN, async () => {
      await db.query(
        `INSERT INTO public.branches (legal_entity_id, name, code, city, state) VALUES ($1::uuid, 'Bengaluru HQ', 'BLR-01', 'Bengaluru', 'KA')`,
        [entityId]
      );
    });

    const orgBSees = await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT name FROM public.legal_entities`)).rows
    );
    expect(orgBSees).toHaveLength(0);
  });

  it('SEC-14.2-01: Dynamic RBAC evaluates finance_admin permission and blocks unauthorized employee', async () => {
    const finCan = await asUser(db, U_A_FIN, async () =>
      (await db.query(`SELECT public.has_permission('payroll.approve') AS ok`)).rows[0].ok
    );
    const empCan = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.has_permission('payroll.approve') AS ok`)).rows[0].ok
    );
    expect(finCan).toBe(true);
    expect(empCan).toBe(false);
  });

  it('SEC-14.2-01: Salary bands hidden from standard employees but visible to HR/Admin', async () => {
    await asService(db, async () => {
      const g = await db.query(`INSERT INTO public.job_grades (organisation_id, code, name, level_rank) VALUES ($1::uuid, 'L4', 'Senior', 4) RETURNING id`, [ORG_A]);
      await db.query(
        `INSERT INTO public.salary_bands (organisation_id, grade_id, min_annual, mid_annual, max_annual) VALUES ($1::uuid, $2::uuid, 1200000, 1800000, 2400000)`,
        [ORG_A, g.rows[0].id]
      );
    });
    const empRows = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT * FROM public.salary_bands`)).rows);
    const adminRows = await asUser(db, U_A_ADMIN, async () => (await db.query(`SELECT * FROM public.salary_bands`)).rows);
    expect(empRows).toHaveLength(0);
    expect(adminRows).toHaveLength(1);
  });

  it('WFL-10.1-01/02/04: 2-step expense workflow enforces anti-self-approval, manager -> finance progression, and emits outbox events', async () => {
    const instanceId = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.start_workflow('expense_claim', 'exp-001', '{"amount": 4500}'::jsonb) AS id`)).rows[0].id
    );

    // Self-approval blocked
    await expect(
      asUser(db, U_A_EMP, async () => {
        await db.query(`SELECT public.decide_workflow_step($1::uuid, 'approved', 'self')`, [instanceId]);
      })
    ).rejects.toThrow(/self-approval/i);

    // Step 1: Manager approves -> remains pending for step 2 (Finance)
    const afterStep1 = await asUser(db, U_A_MGR, async () =>
      (await db.query(`SELECT public.decide_workflow_step($1::uuid, 'approved', 'Valid receipt') AS st`, [instanceId])).rows[0].st
    );
    expect(afterStep1).toBe('pending');

    // Step 2: Finance approves -> completed approved
    const afterStep2 = await asUser(db, U_A_FIN, async () =>
      (await db.query(`SELECT public.decide_workflow_step($1::uuid, 'approved', 'Cleared for payout') AS st`, [instanceId])).rows[0].st
    );
    expect(afterStep2).toBe('approved');

    // Outbox events recorded
    const events = await asService(db, async () =>
      (await db.query(`SELECT event_type FROM public.domain_events WHERE entity_id = 'exp-001' ORDER BY created_at ASC`)).rows
    );
    expect(events.map((e: any) => e.event_type)).toEqual([
      'workflow.pending_approval',
      'workflow.pending_approval',
      'workflow.approved',
    ]);
  });

  it('WFL-10.1-04: Active delegation routes approval to delegate automatically', async () => {
    await asUser(db, U_A_MGR, async () => {
      await db.query(
        `INSERT INTO public.workflow_delegations (delegator_id, delegate_id, entity_types, starts_on, ends_on, reason)
         VALUES ($1::uuid, $2::uuid, ARRAY['leave_request'], CURRENT_DATE - 1, CURRENT_DATE + 5, 'OOO')`,
        [U_A_MGR, U_A_DELEGATE]
      );
    });
    const instId = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.start_workflow('leave_request', 'lv-001', '{}'::jsonb) AS id`)).rows[0].id
    );
    const step = await asService(db, async () =>
      (await db.query(`SELECT assigned_approver_id, delegated_from_id FROM public.workflow_step_actions WHERE instance_id = $1::uuid`, [instId])).rows[0]
    );
    expect(step.assigned_approver_id).toBe(U_A_DELEGATE);
    expect(step.delegated_from_id).toBe(U_A_MGR);

    // Rejection requires comment
    await expect(
      asUser(db, U_A_DELEGATE, async () => {
        await db.query(`SELECT public.decide_workflow_step($1::uuid, 'rejected', '')`, [instId]);
      })
    ).rejects.toThrow(/comment/i);

    const st = await asUser(db, U_A_DELEGATE, async () =>
      (await db.query(`SELECT public.decide_workflow_step($1::uuid, 'rejected', 'Team freeze window') AS st`, [instId])).rows[0].st
    );
    expect(st).toBe('rejected');
  });

  it('NTF-12.3-02: Clients cannot tamper with domain_events or notification_deliveries directly', async () => {
    await expect(
      asUser(db, U_A_EMP, async () => {
        await db.query(`INSERT INTO public.domain_events (event_type, entity_type, entity_id) VALUES ('fake', 'fake', '1')`);
      })
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser(db, U_A_EMP, async () => {
        await db.query(`INSERT INTO public.notification_deliveries (recipient_id, channel, status) VALUES ($1::uuid, 'email', 'sent')`, [U_A_EMP]);
      })
    ).rejects.toThrow(/permission denied/i);
  });
});
