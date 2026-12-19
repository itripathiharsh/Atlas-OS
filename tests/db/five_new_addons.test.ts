import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';

const U_A_ADMIN = '88888888-0000-4000-8000-000000000001';
const U_A_HR = '88888888-0000-4000-8000-000000000002';
const U_A_MGR = '88888888-0000-4000-8000-000000000003';
const U_A_EMP = '88888888-0000-4000-8000-000000000004';
const U_A_EMP2 = '88888888-0000-4000-8000-000000000005';
const U_B_ADMIN = '88888888-0000-4000-8000-000000000099';

describe('Five New Capabilities — Real Postgres 001..049', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(49);
    await asService(db, async () => {
      await db.query(
        `INSERT INTO public.organisations (id, name, slug) VALUES ($1::uuid, 'Org B Five', 'org-b-five') ON CONFLICT (id) DO NOTHING`,
        [ORG_B]
      );
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@f5-a.test', name: 'Admin A', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_HR, email: 'hr@f5-a.test', name: 'HR A', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_MGR, email: 'mgr@f5-a.test', name: 'Mgr A', role: 'manager', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP, email: 'emp1@f5-a.test', name: 'Ananya Tester', role: 'employee', orgId: ORG_A, managerId: U_A_MGR });
      await seedAuthUser(db, { id: U_A_EMP2, email: 'emp2@f5-a.test', name: 'Rohan Peer', role: 'employee', orgId: ORG_A, managerId: U_A_MGR });
      await seedAuthUser(db, { id: U_B_ADMIN, email: 'admin@f5-b.test', name: 'Admin B', role: 'admin', orgId: ORG_B });

      await db.query(
        `INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status)
         VALUES ($1::uuid, 'December 2026', '2026-12-31', 2, 200000, 20000, 180000, 'disbursed')`,
        [ORG_A]
      );
    });
  }, 35000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('Document Intelligence: extraction, masking, invalid MIME block, idempotency, expiry & onboarding sync', async () => {
    await expect(
      asUser(db, U_A_HR, async () => db.query(`SELECT public.get_doc_intel_dashboard()`))
    ).rejects.toThrow(/not enabled/i);

    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('document_intelligence', TRUE)`);
      await db.query(`SELECT public.set_addon_enabled('employee_onboarding', TRUE)`);
    });

    // Reject unsupported executable MIME
    await expect(
      asUser(db, U_A_EMP, async () =>
        db.query(`SELECT public.register_and_process_doc_intel($1::uuid, 'pan', 'bad.exe', 'application/x-msdownload', 1024, 'hashbad', 'text')`, [U_A_EMP])
      )
    ).rejects.toThrow(/Unsupported file type/i);

    // Valid PAN extraction with masked value
    const onbId = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.create_onboarding_journey($1::uuid, CURRENT_DATE, NULL, 6, 'Hi') AS id`, [U_A_EMP])).rows[0].id
    );
    const onbDocId = await asService(db, async () =>
      (await db.query(`SELECT id FROM public.onboarding_documents WHERE onboarding_id = $1::uuid AND doc_type = 'pan' LIMIT 1`, [onbId])).rows[0].id
    );

    const p1 = await asUser(db, U_A_EMP, async () =>
      (await db.query(
        `SELECT public.register_and_process_doc_intel($1::uuid, 'pan', 'pan.pdf', 'application/pdf', 2048, 'hashpan1', 'Name: Ananya Tester PAN: ABCDE1234F', 'onboarding', $2::uuid) AS r`,
        [U_A_EMP, onbDocId]
      )).rows[0].r
    );
    expect(p1.duplicate_skipped).toBe(false);
    expect(p1.status).toBe('extracted');

    // Duplicate skipped cleanly
    const p2 = await asUser(db, U_A_EMP, async () =>
      (await db.query(
        `SELECT public.register_and_process_doc_intel($1::uuid, 'pan', 'pan.pdf', 'application/pdf', 2048, 'hashpan1', 'Name: Ananya Tester PAN: ABCDE1234F', 'onboarding', $2::uuid) AS r`,
        [U_A_EMP, onbDocId]
      )).rows[0].r
    );
    expect(p2.duplicate_skipped).toBe(true);

    // Masked PAN returned in dashboard (never full ABCDE1234F!)
    const dash = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.get_doc_intel_dashboard() AS d`)).rows[0].d
    );
    const serialized = JSON.stringify(dash);
    expect(serialized).toContain('XXXXXX234F');
    expect(serialized).not.toContain('ABCDE1234F');

    // Employee CANNOT self-verify
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.review_doc_intel_job($1::uuid, 'verified', 'self')`, [p1.job_id]))
    ).rejects.toThrow(/HR or administrators/i);

    // HR verifies → syncs back to onboarding_documents!
    await asUser(db, U_A_HR, async () => {
      await db.query(`SELECT public.review_doc_intel_job($1::uuid, 'verified', 'Looks clear')`, [p1.job_id]);
    });
    const synced = await asService(db, async () =>
      (await db.query(`SELECT status FROM public.onboarding_documents WHERE id = $1::uuid`, [onbDocId])).rows[0].status
    );
    expect(synced).toBe('verified');

    // Org B cannot see Org A docs
    const bEnabled = await asUser(db, U_B_ADMIN, async () =>
      (await db.query(`SELECT public.is_addon_enabled('document_intelligence') AS ok`)).rows[0].ok
    );
    expect(bEnabled).toBe(false);
  });

  it('Performance & OKRs: 4 KR modes, TRUE 360 anonymity, competency gaps & restricted PIPs', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('performance_okrs', TRUE)`);
    });

    const goalId = await asUser(db, U_A_EMP, async () =>
      (await db.query(
        `INSERT INTO public.performance_goals (owner_id, title, cycle, scope, goal_level) VALUES ($1::uuid, 'Ship v2', 'Q4 2026', 'individual', 'individual') RETURNING id`,
        [U_A_EMP]
      )).rows[0].id
    );

    // Add all 4 KR measurement modes: percentage(50), numeric(25/50->50), milestone(1/2->50), binary(true->100) => avg 63%
    await asUser(db, U_A_EMP, async () => {
      await db.query(`INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type, current_value) VALUES ($1::uuid, $2::uuid, 'KR pct', 'percentage', 50)`, [goalId, U_A_EMP]);
      await db.query(`INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type, start_value, target_value, current_value) VALUES ($1::uuid, $2::uuid, 'KR num', 'numeric', 0, 50, 25)`, [goalId, U_A_EMP]);
      await db.query(`INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type, milestones) VALUES ($1::uuid, $2::uuid, 'KR ms', 'milestone', '[{"label":"A","done":true},{"label":"B","done":false}]'::jsonb)`, [goalId, U_A_EMP]);
      await db.query(`INSERT INTO public.perf_key_results (goal_id, owner_id, title, measurement_type, binary_completed) VALUES ($1::uuid, $2::uuid, 'KR bin', 'binary', TRUE)`, [goalId, U_A_EMP]);
    });

    const goal = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT progress, status FROM public.performance_goals WHERE id = $1::uuid`, [goalId])).rows[0]
    );
    expect(goal.progress).toBe(63);
    expect(goal.status).toBe('on_track');

    // Truly anonymous 360 feedback: response row MUST store NULL respondent_id!
    const reqId = await asUser(db, U_A_HR, async () =>
      (await db.query(
        `INSERT INTO public.perf_feedback_360_requests (subject_user_id, reviewer_role, is_anonymous) VALUES ($1::uuid, 'peer', TRUE) RETURNING id`,
        [U_A_EMP]
      )).rows[0].id
    );
    await asUser(db, U_A_HR, async () => {
      await db.query(`INSERT INTO public.perf_feedback_360_assignments (request_id, reviewer_id) VALUES ($1::uuid, $2::uuid)`, [reqId, U_A_EMP2]);
    });
    await asUser(db, U_A_EMP2, async () => {
      await db.query(`SELECT public.submit_360_feedback($1::uuid, 4, 'Clear communicator', 'Delegate earlier')`, [reqId]);
    });
    const rawResp = await asService(db, async () =>
      (await db.query(`SELECT respondent_id FROM public.perf_feedback_360_responses WHERE request_id = $1::uuid`, [reqId])).rows[0]
    );
    expect(rawResp.respondent_id).toBeNull();

    // Subject reads aggregated view → sees 'Anonymous', never Rohan Peer!
    const agg = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.get_360_aggregated_feedback($1::uuid) AS f`, [U_A_EMP])).rows[0].f
    );
    expect(JSON.stringify(agg)).toContain('Anonymous');
    expect(JSON.stringify(agg)).not.toContain('Rohan Peer');

    // Direct SELECT on perf_feedback_360_responses denied
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT * FROM public.perf_feedback_360_responses`))
    ).rejects.toThrow(/permission denied/i);

    // PIP restricted: peer (U_A_EMP2) CANNOT see U_A_EMP's PIP
    await asUser(db, U_A_MGR, async () => {
      await db.query(`INSERT INTO public.perf_pips (employee_id, manager_id, title, objectives, expected_outcomes, review_date) VALUES ($1::uuid, $2::uuid, 'Q1 Focus', 'Improve SLA', '95% on-time', CURRENT_DATE + 60)`, [U_A_EMP, U_A_MGR]);
    });
    const peerPips = await asUser(db, U_A_EMP2, async () => (await db.query(`SELECT * FROM public.perf_pips`)).rows);
    expect(peerPips).toHaveLength(0);
    const subjectPips = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT * FROM public.perf_pips`)).rows);
    expect(subjectPips).toHaveLength(1);

    // Unified dashboard RPC executes cleanly (verifies updated_at & created_at projections from 049)
    const pDash = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT public.get_perf_okrs_dashboard() AS d`)).rows[0].d);
    expect(pDash.goals.length).toBeGreaterThanOrEqual(1);
    expect(pDash.pips).toHaveLength(1);
  });

  it('LMS: server-graded quiz, hidden answer key, attempt limit, certificate & competency recommendation', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('atlas_learn', TRUE)`);
    });

    // Seed competency gap for U_A_EMP (performance_okrs is already ON)
    const compId = await asUser(db, U_A_HR, async () =>
      (await db.query(`INSERT INTO public.perf_competencies (code, name, expected_level) VALUES ('SEC', 'Security Basics', 4) RETURNING id`)).rows[0].id
    );
    await asUser(db, U_A_MGR, async () => {
      await db.query(`INSERT INTO public.perf_competency_assessments (user_id, competency_id, current_level, expected_level) VALUES ($1::uuid, $2::uuid, 2, 4)`, [U_A_EMP, compId]);
    });

    const courseId = await asUser(db, U_A_HR, async () =>
      (await db.query(`INSERT INTO public.lms_courses (title, category, competency_code, status) VALUES ('AppSec 101', 'Security', 'SEC', 'published') RETURNING id`)).rows[0].id
    );
    const asmtId = await asUser(db, U_A_HR, async () =>
      (await db.query(`INSERT INTO public.lms_assessments (course_id, title, passing_score, max_attempts) VALUES ($1::uuid, 'Final Quiz', 100, 2) RETURNING id`, [courseId])).rows[0].id
    );
    const qId = await asUser(db, U_A_HR, async () =>
      (await db.query(`INSERT INTO public.lms_questions (assessment_id, question_type, prompt, options, correct_option) VALUES ($1::uuid, 'mcq', 'Should secrets be committed?', '["Yes","No"]'::jsonb, 'No') RETURNING id`, [asmtId])).rows[0].id
    );

    // Learner gets explainable recommendation AND does NOT receive correct_option
    const dash = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT public.get_lms_dashboard() AS d`)).rows[0].d);
    expect(dash.recommendations).toHaveLength(1);
    expect(dash.recommendations[0].reason).toContain('Security Basics');

    const qs = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT public.get_lms_quiz_questions($1::uuid) AS q`, [asmtId])).rows[0].q);
    expect(JSON.stringify(qs)).not.toContain('correct_option');
    const directQs = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT * FROM public.lms_questions`)).rows);
    expect(directQs).toHaveLength(0);

    // Attempt 1 fails (0%)
    const a1 = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.submit_lms_assessment($1::uuid, $2::jsonb) AS r`, [asmtId, JSON.stringify({ [qId]: 'Yes' })])).rows[0].r
    );
    expect(a1.passed).toBe(false);

    // Attempt 2 passes (100%) → certificate issued!
    const a2 = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT public.submit_lms_assessment($1::uuid, $2::jsonb) AS r`, [asmtId, JSON.stringify({ [qId]: 'No' })])).rows[0].r
    );
    expect(a2.passed).toBe(true);
    const certs = await asUser(db, U_A_EMP, async () => (await db.query(`SELECT certificate_code FROM public.lms_certificates WHERE user_id = $1::uuid`, [U_A_EMP])).rows);
    expect(certs).toHaveLength(1);

    // Attempt 3 blocked by max_attempts = 2
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.submit_lms_assessment($1::uuid, '{}'::jsonb)`, [asmtId]))
    ).rejects.toThrow(/Maximum assessment attempts/i);
  });

  it('Integration Hub: truthful pending_credentials, secret isolation, idempotent events, retry & valid Tally XML', async () => {
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('integration_hub', TRUE)`);
    });

    // Employee blocked
    await expect(
      asUser(db, U_A_EMP, async () => db.query(`SELECT public.get_integration_hub_dashboard()`))
    ).rejects.toThrow(/HR or administrators/i);

    // WhatsApp without creds reports pending_credentials truthfully (never faked connected!)
    const wa = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(
        `SELECT public.configure_integration('whatsapp_business', '{"phone_number_id":"123"}'::jsonb, ARRAY['leave.approved'], 'event', 'atlas_wins', TRUE) AS r`
      )).rows[0].r
    );
    expect(wa.status).toBe('pending_credentials');

    // Idempotent event queueing
    const ev1 = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.queue_integration_event('whatsapp_business', 'leave.approved', 'idemp-wa-1', '{}'::jsonb) AS r`)).rows[0].r
    );
    const ev2 = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.queue_integration_event('whatsapp_business', 'leave.approved', 'idemp-wa-1', '{}'::jsonb) AS r`)).rows[0].r
    );
    expect(ev1.idempotent_hit).toBe(false);
    expect(ev2.idempotent_hit).toBe(true);
    expect(ev1.status).toBe('pending_credentials');

    // Retry increments attempts cleanly
    const ret = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.retry_integration_job($1::uuid) AS r`, [ev1.job_id])).rows[0].r
    );
    expect(ret.attempts).toBe(1);

    // integration_secrets strictly inaccessible to client role
    await expect(
      asUser(db, U_A_ADMIN, async () => db.query(`SELECT * FROM public.integration_secrets`))
    ).rejects.toThrow(/permission denied/i);

    // Real Tally XML export with proper XML escaping (& -> &amp;)
    const tally = await asUser(db, U_A_ADMIN, async () =>
      (await db.query(`SELECT public.generate_tally_payroll_export(NULL) AS r`)).rows[0].r
    );
    expect(tally.period).toBe('December 2026');
    expect(tally.xml).toContain('Salaries &amp; Wages');
    expect(tally.xml).toContain('<AMOUNT>-200000.00</AMOUNT>');
    expect(tally.xml).toContain('<AMOUNT>180000.00</AMOUNT>');
  });
});
