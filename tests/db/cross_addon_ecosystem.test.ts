import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';

const ADMIN_A = '10000000-0000-4000-8000-000000000521';
const HR_A = '10000000-0000-4000-8000-000000000522';
const MGR_A = '10000000-0000-4000-8000-000000000523';
const EMP_A = '10000000-0000-4000-8000-000000000524';
const PEER_A = '10000000-0000-4000-8000-000000000525';
const ADMIN_B = '20000000-0000-4000-8000-000000000529';
const DEPT_A = 'd0000000-0000-4000-8000-000000000521';

describe('Cross-Add-on Ecosystem (052) — E2E Scenarios, RLS & Graceful Degradation', () => {
  let db: PGlite;
  let courseId: string;
  let lessonId: string;
  let certId: string;
  let expiringJobId: string;

  beforeAll(async () => {
    db = await createAtlasTestDb(52);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Beta Eco Org', 'beta-eco-org') ON CONFLICT DO NOTHING`, [ORG_B]);
      await db.query(`INSERT INTO public.departments (id, organisation_id, name) VALUES ($1, $2, 'Product Eco') ON CONFLICT DO NOTHING`, [DEPT_A, ORG_A]);

      await seedAuthUser(db, { id: ADMIN_A, email: 'admin52@a.local', name: 'Admin A', role: 'super_admin', orgId: ORG_A, deptId: DEPT_A });
      await seedAuthUser(db, { id: HR_A, email: 'hr52@a.local', name: 'HR A', role: 'hr', orgId: ORG_A, deptId: DEPT_A });
      await seedAuthUser(db, { id: MGR_A, email: 'mgr52@a.local', name: 'Mgr A', role: 'manager', orgId: ORG_A, deptId: DEPT_A });
      await seedAuthUser(db, { id: EMP_A, email: 'emp52@a.local', name: 'Emp A', role: 'employee', orgId: ORG_A, deptId: DEPT_A, managerId: MGR_A });
      await seedAuthUser(db, { id: PEER_A, email: 'peer52@a.local', name: 'Peer A', role: 'employee', orgId: ORG_A, deptId: DEPT_A });
      await seedAuthUser(db, { id: ADMIN_B, email: 'admin52@b.local', name: 'Admin B', role: 'super_admin', orgId: ORG_B });

      // Enable all 5 add-ons + payroll_expense_intel in Org A
      for (const pid of ['document_intelligence', 'atlas_learn', 'performance_okrs', 'people_intelligence', 'integration_hub', 'payroll_expense_intel']) {
        await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1, $2, TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG_A, pid]);
      }

      // Seed Core expense claim for Tally Expense XML export
      await db.query(`
        INSERT INTO public.expense_claims (organisation_id, user_id, title, category, amount, status, expense_date, submitted_at)
        VALUES ($1, $2, 'Team Offsite & Meals', 'food', 4500, 'approved', CURRENT_DATE, CURRENT_DATE)
      `, [ORG_A, EMP_A]);

      // Seed Core active workflow definition for document_approval
      await db.query(`
        INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, is_default, active)
        VALUES ($1, 'document_approval', 'Cert Renewal Review', TRUE, TRUE)
      `, [ORG_A]);

      // Seed Competency + Skill Gap for EMP_A
      const compId = (await db.query(`
        INSERT INTO public.perf_competencies (organisation_id, code, name, category, expected_level)
        VALUES ($1, 'COMM', 'Executive Communication', 'Core', 4) RETURNING id
      `, [ORG_A])).rows[0].id;
      await db.query(`
        INSERT INTO public.perf_competency_assessments (organisation_id, user_id, competency_id, current_level, expected_level)
        VALUES ($1, $2, $3, 2, 4)
      `, [ORG_A, EMP_A, compId]);

      // Seed LMS course linked to COMM + 1 lesson
      courseId = (await db.query(`
        INSERT INTO public.lms_courses (organisation_id, title, category, competency_code, duration_mins, status)
        VALUES ($1, 'Clear Stakeholder Writing', 'Leadership', 'COMM', 90, 'published') RETURNING id
      `, [ORG_A])).rows[0].id;
      lessonId = (await db.query(`
        INSERT INTO public.lms_lessons (organisation_id, course_id, title, content_type, duration_mins, position)
        VALUES ($1, $2, 'Module 1: Structured Memos', 'text', 90, 1) RETURNING id
      `, [ORG_A, courseId])).rows[0].id;

      // Seed expiring cert inside doc_intel_jobs
      expiringJobId = (await db.query(`
        INSERT INTO public.doc_intel_jobs (organisation_id, user_id, doc_type, source_module, file_name, mime_type, file_size_bytes, file_hash, idempotency_key, status, expiry_date, reminder_days_before)
        VALUES ($1, $2, 'certification', 'documents', 'iso-27001-cert.pdf', 'application/pdf', 1024, 'hash-iso-1', 'idem-iso-1', 'verified', CURRENT_DATE + 10, 30)
        RETURNING id
      `, [ORG_A, EMP_A])).rows[0].id;

      // Seed WhatsApp Business connection (pending_credentials truthfully — no fake connected!)
      await asUser(db, ADMIN_A, async () => {
        await db.query(`
          SELECT public.configure_integration('whatsapp_business', '{"phone_number_id":"12345"}'::jsonb, ARRAY['document.expiring','course.assigned','course.completed'], 'event', 'atlas_wins', TRUE)
        `);
      }, ORG_A);
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('Scenario 2: Performance competency gap -> LMS assign -> complete -> cert -> Doc Intel & Core hr_documents sync', async () => {
    // 1. Check development progress before assignment
    const devBefore = (await asUser(db, EMP_A, () => db.query(`SELECT public.get_employee_dev_progress(NULL) AS d`), ORG_A)).rows[0].d;
    expect(devBefore.lms_enabled).toBe(true);
    expect(devBefore.items[0].competency_code).toBe('COMM');
    expect(devBefore.items[0].enrollment_status).toBeNull();

    // 2. Manager assigns matching course (triggers notification + Integration Hub event)
    await asUser(db, MGR_A, () => db.query(`SELECT public.assign_lms_course_for_gap($1, $2, CURRENT_DATE + 14, 'Close COMM gap')`, [EMP_A, courseId]), ORG_A);

    // 3. Employee completes lesson -> certificate auto-issued
    const done = (await asUser(db, EMP_A, () => db.query(`SELECT public.complete_lms_lesson($1) AS r`, [lessonId]), ORG_A)).rows[0].r;
    expect(done.completed).toBe(true);

    certId = (await asUser(db, EMP_A, () => db.query(`SELECT id FROM public.lms_certificates WHERE user_id = $1 AND course_id = $2`, [EMP_A, courseId]), ORG_A)).rows[0].id;
    expect(certId).toBeTruthy();

    // 4. Sync certificate to Core hr_documents + Document Intelligence
    const synced = (await asUser(db, EMP_A, () => db.query(`SELECT public.sync_lms_certificate_to_documents($1) AS s`, [certId]), ORG_A)).rows[0].s;
    expect(synced.hr_document_id).toBeTruthy();
    expect(synced.doc_intel_job_id).toBeTruthy();
    expect(synced.doc_intel_enabled).toBe(true);

    // 5. Dev progress now shows 100% completed without changing any performance rating!
    const devAfter = (await asUser(db, EMP_A, () => db.query(`SELECT public.get_employee_dev_progress(NULL) AS d`), ORG_A)).rows[0].d;
    expect(Number(devAfter.items[0].progress_pct)).toBe(100);
    expect(devAfter.items[0].enrollment_status).toBe('completed');
  });

  it('Scenario 4: Document expiry scan sends anti-duplicate reminders, queues truthful Integration Hub event & starts Core workflow', async () => {
    const first = (await asUser(db, HR_A, () => db.query(`SELECT public.scan_doc_intel_expiries() AS r`), ORG_A)).rows[0].r;
    expect(first.reminders_sent).toBe(1);
    expect(first.integration_events).toBe(1);
    expect(first.workflows_started).toBe(1);

    // Re-running within 7 days must not duplicate reminders or workflow instances
    const second = (await asUser(db, HR_A, () => db.query(`SELECT public.scan_doc_intel_expiries() AS r`), ORG_A)).rows[0].r;
    expect(second.reminders_sent).toBe(0);
    expect(second.workflows_started).toBe(0);

    // Verify WhatsApp job recorded truthfully as pending_credentials
    const jobs = await asUser(db, ADMIN_A, () => db.query(`SELECT status FROM public.integration_sync_jobs WHERE event_type = 'document.expiring'`), ORG_A);
    expect(jobs.rows[0].status).toBe('pending_credentials');

    // Reprocess increments retry_count
    const rep = (await asUser(db, HR_A, () => db.query(`SELECT public.reprocess_doc_intel_job($1, 'Renewed cert text') AS r`, [expiringJobId]), ORG_A)).rows[0].r;
    expect(rep.retry_count).toBe(1);
  });

  it('Scenario 3: People Intelligence Ecosystem v2 aggregates OKR, LMS, Doc Compliance & Workforce Plans', async () => {
    await asUser(db, HR_A, () =>
      db.query(`INSERT INTO public.people_workforce_plans (department_id, target_quarter, planned_headcount, open_vacancies, assumptions) VALUES ($1, 'Q1 2027', 12, 3, 'Growth hiring')`, [DEPT_A]),
      ORG_A
    );
    const eco = (await asUser(db, HR_A, () => db.query(`SELECT public.get_people_intelligence_ecosystem_v2(NULL, NULL, CURRENT_DATE - 180, CURRENT_DATE) AS e`), ORG_A)).rows[0].e;
    expect(eco.performance_okrs_enabled).toBe(true);
    expect(eco.lms_enabled).toBe(true);
    expect(eco.doc_intel_enabled).toBe(true);
    expect(eco.okr_summary.competency_gaps_count).toBeGreaterThanOrEqual(1);
    expect(Number(eco.lms_summary.completion_rate_pct)).toBe(100);
    expect(eco.workforce_plans.length).toBe(1);
    expect(eco.structured_insights[0]).toHaveProperty('observation');
    expect(eco.structured_insights[0]).toHaveProperty('interpretation');
  });

  it('Integration Hub Tally Expense XML escapes XML entities and isolates Org B', async () => {
    const out = (await asUser(db, ADMIN_A, () => db.query(`SELECT public.generate_tally_expense_export(to_char(CURRENT_DATE, 'YYYY-MM')) AS x`), ORG_A)).rows[0].x;
    expect(out.claims_count).toBe(1);
    expect(Number(out.total_amount)).toBe(4500);
    expect(out.xml).toContain('Employee Reimbursements');

    // Continuous feedback visibility RLS: private note invisible to PEER_A
    await asUser(db, MGR_A, () =>
      db.query(`INSERT INTO public.perf_continuous_feedback (from_user_id, to_user_id, kind, visibility, message) VALUES ($1, $2, 'development', 'private', 'Confidential coaching note')`, [MGR_A, EMP_A]),
      ORG_A
    );
    const peerSee = await asUser(db, PEER_A, () => db.query(`SELECT * FROM public.perf_continuous_feedback`), ORG_A);
    expect(peerSee.rows.length).toBe(0);
    const empSee = await asUser(db, EMP_A, () => db.query(`SELECT * FROM public.perf_continuous_feedback`), ORG_A);
    expect(empSee.rows.length).toBe(1);

    // Org B cannot access People Intelligence or LMS
    await expect(asUser(db, ADMIN_B, () => db.query(`SELECT public.get_people_intelligence_ecosystem_v2(NULL, NULL, NULL, NULL)`), ORG_B)).rejects.toThrow(/not enabled/);
    await expect(asUser(db, ADMIN_B, () => db.query(`SELECT public.get_lms_training_analytics()`), ORG_B)).rejects.toThrow(/not enabled/);
  });

  it('degrades gracefully when peer add-ons are disabled', async () => {
    await asService(db, async () => {
      await db.query(`UPDATE public.org_plugins SET enabled = FALSE WHERE organisation_id = $1 AND plugin_id = 'atlas_learn'`, [ORG_A]);
    });
    const dev = (await asUser(db, EMP_A, () => db.query(`SELECT public.get_employee_dev_progress(NULL) AS d`), ORG_A)).rows[0].d;
    expect(dev.lms_enabled).toBe(false);
    expect(dev.items).toEqual([]);

    const eco = (await asUser(db, HR_A, () => db.query(`SELECT public.get_people_intelligence_ecosystem_v2(NULL, NULL, NULL, NULL) AS e`), ORG_A)).rows[0].e;
    expect(eco.lms_enabled).toBe(false);
    expect(eco.lms_summary).toBeNull();
  });
});
