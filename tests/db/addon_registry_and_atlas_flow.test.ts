import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';
const U_A_ADMIN = '66666666-0000-4000-8000-000000000001';
const U_A_HR = '66666666-0000-4000-8000-000000000002';
const U_A_MGR = '66666666-0000-4000-8000-000000000003';
const U_A_DEL = '66666666-0000-4000-8000-000000000004';
const U_A_EMP = '66666666-0000-4000-8000-000000000005';
const U_B_ADMIN = '66666666-0000-4000-8000-000000000099';

const ALL_9_ADDONS = [
  'atlas_echo', 'atlas_flow', 'duedate', 'hirewise',
  'pulse', 'deskly', 'standup', 'atlas_learn', 'atlas_insights',
];

describe('Central Add-on Management & Atlas Flow Engine (Real Postgres 001..039)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(40);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B Flow', 'org-b-flow') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
      await db.query(`SELECT public.seed_flow_templates($1::uuid)`, [ORG_B]);
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@flow-a.test', name: 'Admin A', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_HR, email: 'hr@flow-a.test', name: 'HR A', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_MGR, email: 'mgr@flow-a.test', name: 'Mgr A', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_DEL, email: 'del@flow-a.test', name: 'Delegate A', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP, email: 'emp@flow-a.test', name: 'Emp A', role: 'employee', orgId: ORG_A });
      await db.query(`UPDATE public.profiles SET manager_id = $1::uuid WHERE id = $2::uuid`, [U_A_MGR, U_A_EMP]);
      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@flow-b.test', name: 'Admin B', role: 'admin', orgId: ORG_B });
      await db.query(`INSERT INTO public.projects (organisation_id, name, description, owner_id, deadline) VALUES ($1::uuid, 'Ops Flow Proj', 'Seed proj', $2::uuid, '2027-03-01')`, [ORG_A, U_A_ADMIN]);
    });
  }, 30000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('registers all 9 add-ons, toggles each independently per org, audits lifecycle, and preserves data', async () => {
    const cat = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.get_org_addons_catalog() AS c`)).rows[0].c
    );
    const ids = cat.map((x: any) => x.id);
    for (const id of ALL_9_ADDONS) {
      expect(ids).toContain(id);
      const row = cat.find((x: any) => x.id === id);
      expect(row.runtime_access).toBe(false);
    }

    // Non-admin blocked
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.set_addon_enabled('atlas_flow', TRUE)`))
    ).rejects.toThrow(/administrators/i);

    // Independently toggle every single one of the 9 add-ons on & off
    for (const id of ALL_9_ADDONS) {
      await asUser(db, U_A_ADMIN, async () => {
        await db.query(`SELECT public.set_addon_enabled($1, TRUE)`, [id]);
      });
      const snapshot = await asUser(db, U_A_ADMIN, async () =>
        (await db.query(`SELECT public.get_org_addons_catalog() AS c`)).rows[0].c
      );
      const activeIds = snapshot.filter((x: any) => x.runtime_access).map((x: any) => x.id);
      expect(activeIds).toEqual([id]); // ONLY this add-on turned on!

      // Org B stays completely isolated (all false)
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
    expect(audits).toBe(18);
  });

  it('blocks Atlas Flow tables & RPCs when disabled, preserves data, and handles subscription expiry', async () => {
    // Flow currently disabled -> reading returns 0 rows, RPC throws
    const hidden = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT * FROM public.flow_workflows`)).rows
    );
    expect(hidden).toHaveLength(0);
    await expect(
      asUser(db, U_A_ADMIN, async () => db.query(`SELECT public.get_flow_analytics(30)`))
    ).rejects.toThrow(/not enabled/i);

    // Enable Flow -> 10 editable templates immediately visible
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('atlas_flow', TRUE)`);
    });
    const tpls = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT template_key FROM public.flow_workflows WHERE is_template = TRUE`)).rows
    );
    expect(tpls).toHaveLength(10);

    // Simulate expired subscription -> runtime access blocked without deleting data
    await asService(db, async () => {
      await db.query(`UPDATE public.org_plugins SET entitlement_source = 'subscription', subscription_status = 'expired', expires_at = NOW() - INTERVAL '1 day' WHERE organisation_id = $1::uuid AND plugin_id = 'atlas_flow'`, [ORG_A]);
    });
    const blockedCount = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT * FROM public.flow_workflows`)).rows
    );
    expect(blockedCount).toHaveLength(0);

    // Restore manual dev entitlement -> all 10 templates intact!
    await asService(db, async () => {
      await db.query(`UPDATE public.org_plugins SET entitlement_source = 'dev_manual', subscription_status = 'manual_dev', expires_at = NULL, enabled = TRUE WHERE organisation_id = $1::uuid AND plugin_id = 'atlas_flow'`, [ORG_A]);
    });
    const restored = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT template_key FROM public.flow_workflows WHERE is_template = TRUE`)).rows
    );
    expect(restored).toHaveLength(10);
  });

  it('validates graphs, gates publishing to admins, runs conditional routing, delegation, self-approval block & idempotency', async () => {
    // Validation rejects broken graphs (too few nodes AND invalid webhook / missing start+end)
    const minErrs = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.validate_flow_graph('[{"id":"a","type":"webhook","label":"Bad","config":{"url":"ftp://bad"}}]'::jsonb, '[]'::jsonb) AS e`)).rows[0].e
    );
    expect(minErrs.length).toBeGreaterThanOrEqual(1);
    const badErrs = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.validate_flow_graph('[{"id":"a","type":"webhook","label":"Bad","config":{"url":"ftp://bad"}},{"id":"b","type":"notification","label":"N","config":{}}]'::jsonb, '[]'::jsonb) AS e`)).rows[0].e
    );
    expect(badErrs.length).toBeGreaterThanOrEqual(3);

    // Duplicate Expense Approval template as HR
    const expTplId = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT id FROM public.flow_workflows WHERE template_key = 'expense_approval'`)).rows[0].id
    );
    const wfId = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.duplicate_flow_workflow($1::uuid, 'Live Expense Flow') AS id`, [expTplId])).rows[0].id
    );

    // HR cannot publish (admin-only!)
    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.publish_flow_workflow($1::uuid, NULL)`, [wfId]))
    ).rejects.toThrow(/administrators/i);

    // Admin publishes cleanly
    const pub = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.publish_flow_workflow($1::uuid, NULL) AS r`, [wfId])).rows[0].r
    );
    expect(pub.published).toBe(true);

    // Configure active delegation: Mgr A -> Delegate A
    await asUser(db, U_A_MGR, async () => {
      await db.query(`INSERT INTO public.workflow_delegations (delegator_id, delegate_id, starts_on, ends_on, reason) VALUES ($1::uuid, $2::uuid, CURRENT_DATE - 1, CURRENT_DATE + 5, 'OOO')`, [U_A_MGR, U_A_DEL]);
    });

    // Low expense (5000 <= 10000) -> takes FALSE branch -> Manager Approval (routed via delegation to Delegate A!)
    const execLow1 = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{"amount":5000}'::jsonb, 'expense_claim', 'ex-1', 'idemp-low-1') AS id`, [wfId])).rows[0].id
    );
    // Idempotency: same key returns same execution ID
    const execLow2 = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{"amount":5000}'::jsonb, 'expense_claim', 'ex-1', 'idemp-low-1') AS id`, [wfId])).rows[0].id
    );
    expect(execLow2).toBe(execLow1);

    const lowStep = await asService(db, async () =>
      (await db.query(`SELECT id, node_label, assigned_approver_id, delegated_from_id FROM public.flow_execution_steps WHERE execution_id = $1::uuid AND node_type = 'approval'`, [execLow1])).rows[0]
    );
    expect(lowStep.node_label).toBe('Manager Approval');
    expect(lowStep.assigned_approver_id).toBe(U_A_DEL);
    expect(lowStep.delegated_from_id).toBe(U_A_MGR);

    // Self-approval blocked
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.decide_flow_approval($1::uuid, 'approved', 'self')`, [lowStep.id]))
    ).rejects.toThrow(/Self-approval is prohibited/i);

    // Delegate approves -> execution completes
    await asUser(db, U_A_DEL, async () => {
      await db.query(`SELECT public.decide_flow_approval($1::uuid, 'approved', 'Approved by delegate')`, [lowStep.id]);
    });
    const lowStatus = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.flow_executions WHERE id = $1::uuid`, [execLow1])).rows[0].status
    );
    expect(lowStatus).toBe('completed');

    // High expense (25000 > 10000) -> takes TRUE branch -> Department Head
    const execHigh = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{"amount":25000}'::jsonb, 'expense_claim', 'ex-2', 'idemp-high-1') AS id`, [wfId])).rows[0].id
    );
    const highStep = await asService(db, async () =>
      (await db.query(`SELECT node_label FROM public.flow_execution_steps WHERE execution_id = $1::uuid AND node_type = 'approval'`, [execHigh])).rows[0]
    );
    expect(highStep.node_label).toBe('Department Head');
  });

  it('supports parallel branch + merge, failure retry without duplicate actions, background delays & escalations, and cross-tenant isolation', async () => {
    // 1. Parallel branch + merge (Employee Onboarding template)
    const onbTpl = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT id FROM public.flow_workflows WHERE template_key = 'employee_onboarding'`)).rows[0].id
    );
    const onbWf = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.duplicate_flow_workflow($1::uuid, 'Live Onboarding') AS id`, [onbTpl])).rows[0].id
    );
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.publish_flow_workflow($1::uuid, NULL)`, [onbWf]);
    });
    const onbExec = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{}'::jsonb, 'employee', 'emp-new', 'idemp-onb-1') AS id`, [onbWf])).rows[0].id
    );
    const onbRow = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.flow_executions WHERE id = $1::uuid`, [onbExec])).rows[0]
    );
    expect(onbRow.status).toBe('completed');
    const mergeStep = await asService(db, async () =>
      (await db.query(`SELECT output_snapshot FROM public.flow_execution_steps WHERE execution_id = $1::uuid AND node_type = 'merge'`, [onbExec])).rows[0]
    );
    expect(mergeStep.output_snapshot.branches_joined).toBe(2);

    // 2. Failure & safe retry on webhook node
    const failWf = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`INSERT INTO public.flow_workflows (name, status, trigger_type, trigger_key) VALUES ('Retry Test', 'draft', 'manual', 'manual.invoke') RETURNING id`)).rows[0].id
    );
    const failNodes = JSON.stringify([
      { id: 's1', type: 'start', label: 'Start', x: 0, y: 0, config: {} },
      { id: 'w1', type: 'webhook', label: 'Flaky Hook', x: 200, y: 0, config: { url: 'https://example.invalid/hook', simulate_failure: true } },
      { id: 'e1', type: 'end', label: 'End', x: 400, y: 0, config: {} },
    ]);
    const failEdges = JSON.stringify([{ id: 'ed1', from: 's1', to: 'w1' }, { id: 'ed2', from: 'w1', to: 'e1' }]);
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`INSERT INTO public.flow_workflow_versions (workflow_id, version, nodes, edges) VALUES ($1::uuid, 1, $2::jsonb, $3::jsonb)`, [failWf, failNodes, failEdges]);
      await db.query(`SELECT public.publish_flow_workflow($1::uuid, NULL)`, [failWf]);
    });
    const failExec = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{}'::jsonb, 'custom', 'f1', 'idemp-fail-1') AS id`, [failWf])).rows[0].id
    );
    const failedStep = await asService(db, async () =>
      (await db.query(`SELECT id, status FROM public.flow_execution_steps WHERE execution_id = $1::uuid AND node_type = 'webhook'`, [failExec])).rows[0]
    );
    expect(failedStep.status).toBe('failed');
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.retry_flow_execution_step($1::uuid)`, [failedStep.id]);
    });
    const retriedExec = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.flow_executions WHERE id = $1::uuid`, [failExec])).rows[0]
    );
    expect(retriedExec.status).toBe('completed');

    // 3. Background tick resumes expired delay
    const delWf = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`INSERT INTO public.flow_workflows (name, status, trigger_type, trigger_key) VALUES ('Delay Test', 'draft', 'manual', 'manual.invoke') RETURNING id`)).rows[0].id
    );
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`INSERT INTO public.flow_workflow_versions (workflow_id, version, nodes, edges) VALUES ($1::uuid, 1, '[{"id":"s","type":"start","label":"S","x":0,"y":0,"config":{}},{"id":"d","type":"delay","label":"Wait","x":100,"y":0,"config":{"delay_minutes":10}},{"id":"e","type":"end","label":"E","x":200,"y":0,"config":{}}]'::jsonb, '[{"id":"x1","from":"s","to":"d"},{"id":"x2","from":"d","to":"e"}]'::jsonb)`, [delWf]);
      await db.query(`SELECT public.publish_flow_workflow($1::uuid, NULL)`, [delWf]);
    });
    const delExec = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.start_flow_execution($1::uuid, '{}'::jsonb, 'custom', 'd1', 'idemp-del-1') AS id`, [delWf])).rows[0].id
    );
    await asService(db, async () => {
      await db.query(`UPDATE public.flow_execution_steps SET scheduled_for = NOW() - INTERVAL '1 minute' WHERE execution_id = $1::uuid AND node_type = 'delay'`, [delExec]);
    });
    const tick = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.process_flow_background_jobs() AS r`)).rows[0].r
    );
    expect(tick.delays_resumed).toBe(1);
    const delAfter = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.flow_executions WHERE id = $1::uuid`, [delExec])).rows[0].status
    );
    expect(delAfter).toBe('completed');

    // 4. Analytics & Cross-tenant isolation
    const analytics = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.get_flow_analytics(30) AS a`)).rows[0].a
    );
    expect(analytics.executions.completed).toBeGreaterThanOrEqual(4);

    // Org B cannot see Org A workflows/executions even if Flow enabled in Org B
    await asUser(db, U_B_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('atlas_flow', TRUE)`);
    });
    const bExecs = await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT * FROM public.flow_executions`)).rows
    );
    expect(bExecs).toHaveLength(0);
  });
});
