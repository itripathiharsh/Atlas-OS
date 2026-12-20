import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const U_A_ADMIN = '99999999-0000-4000-8000-000000000001';
const U_A_HR = '99999999-0000-4000-8000-000000000002';
const U_A_EMP = '99999999-0000-4000-8000-000000000004';
const ASSET_LAP = '99999999-0000-4000-8000-000000000301';

describe('Employee Onboarding v2 — Proofs, Assets, Probation, Welcome & Candidate Portal (001..050)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(50);
    await asService(db, async () => {
      await seedAuthUser(db, { id: U_A_ADMIN, email: 'admin@ob2.test', name: 'Admin', role: 'admin', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_HR, email: 'hr@ob2.test', name: 'HR Lead', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: U_A_EMP, email: 'joiner@ob2.test', name: 'New Joiner', role: 'employee', orgId: ORG_A });
      await db.query(
        `INSERT INTO public.it_assets (id, organisation_id, tag, name, category, serial, status)
         VALUES ($1::uuid, $2::uuid, 'LAP-OB2', 'ThinkPad X1', 'laptop', 'SN-X1-99', 'in_stock')`,
        [ASSET_LAP, ORG_A]
      );
    });
    await asUser(db, U_A_ADMIN, async () => {
      await db.query(`SELECT public.set_addon_enabled('employee_onboarding', TRUE)`);
    });
  }, 35000);

  afterAll(async () => {
    if (db) await db.close();
  });

  it('supports candidate invite creation, proof upload transfer on conversion, real proof submission, dynamic asset stock & return, custom probation & rich welcome', async () => {
    // 1. Create candidate invite with custom 45-day probation
    const invId = await asUser(db, U_A_HR, async () =>
      (await db.query(
        `SELECT public.create_candidate_invite(
           'sha256_hash_test_token_001', 'abc123', 'Priya Sharma', 'priya@example.com', 'Frontend Engineer',
           '2027-01-15', NULL, NULL, NULL, 45, 'days', 'Welcome Priya!', 'Handbook v2', '2027-01-15', '10:00 AM', 'https://meet.example/day1', 14
         ) AS id`
      )).rows[0].id
    );
    expect(invId).toBeTruthy();

    // Seed proof uploaded by candidate (server-side service role)
    const proofId = await asService(db, async () =>
      (await db.query(
        `INSERT INTO public.onboarding_candidate_proofs (
           organisation_id, invite_id, doc_type, title, file_name, mime_type, file_size_bytes, storage_path, doc_number_masked, issuing_authority
         ) VALUES ($1::uuid, $2::uuid, 'address_proof', 'Utility Bill', 'bill.pdf', 'application/pdf', 20480, $3, 'XXXX-8899', 'BESCOM')
         RETURNING id`,
        [ORG_A, invId, `${ORG_A}/candidates/${invId}/bill.pdf`]
      )).rows[0].id
    );

    // Employee blocked from reading HR candidate invites
    const empSees = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT * FROM public.onboarding_candidate_invites`)).rows
    );
    expect(empSees).toHaveLength(0);

    // HR verifies candidate proof & converts invite to journey
    await asUser(db, U_A_HR, async () => {
      await db.query(`SELECT public.review_candidate_proof($1::uuid, 'verified', 'Address legible')`, [proofId]);
    });
    const onbId = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.convert_candidate_invite_to_journey($1::uuid, $2::uuid) AS id`, [invId, U_A_EMP])).rows[0].id
    );

    // Confirm custom 45-day probation & transferred proof storage_path
    const journey = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT probation_value, probation_unit, probation_end_date::text AS end_d, handbook_summary FROM public.hr_onboarding WHERE id = $1::uuid`, [onbId])).rows[0]
    );
    expect(journey.probation_value).toBe(45);
    expect(journey.probation_unit).toBe('days');
    expect(journey.end_d).toBe('2027-03-01');
    expect(journey.handbook_summary).toBe('Handbook v2');

    const docs = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT doc_type, file_name, storage_path, status FROM public.onboarding_documents WHERE onboarding_id = $1::uuid AND storage_path IS NOT NULL`, [onbId])).rows
    );
    expect(docs).toHaveLength(1);
    expect(docs[0].file_name).toBe('bill.pdf');
    expect(docs[0].status).toBe('verified');

    // Reject unsafe SVG/executable proof MIME inside submit_onboarding_document_proof
    const panDocId = await asUser(db, U_A_EMP, async () =>
      (await db.query(`SELECT id FROM public.onboarding_documents WHERE onboarding_id = $1::uuid AND doc_type = 'pan' LIMIT 1`, [onbId])).rows[0].id
    );
    await expect(
      asUser(db, U_A_EMP, async () =>
        db.query(`SELECT public.submit_onboarding_document_proof($1::uuid, 'XXXXX1234F', 'evil.svg', 'image/svg+xml', 100, 'x/y.svg')`, [panDocId])
      )
    ).rejects.toThrow(/Unsupported proof format/i);

    // Valid proof submission works
    await asUser(db, U_A_EMP, async () => {
      await db.query(`SELECT public.submit_onboarding_document_proof($1::uuid, 'XXXXX1234F', 'pan.png', 'image/png', 4096, 'org/onb/pan.png', 'Income Tax Dept', '2020-01-01', NULL, 'Clear scan')`, [panDocId]);
    });

    // Dynamic asset allocation + specs + stock sync + return
    const allocId = await asUser(db, U_A_HR, async () =>
      (await db.query(
        `SELECT public.allocate_onboarding_asset_v2($1::uuid, 'laptop', 'ThinkPad X1', 'SN-X1-99', $2::uuid, '{"ram":"16 GB","storage":"512 GB"}'::jsonb, 'new', NULL, 'Kit') AS id`,
        [onbId, ASSET_LAP]
      )).rows[0].id
    );
    expect((await asService(db, async () => (await db.query(`SELECT status FROM public.it_assets WHERE id = $1::uuid`, [ASSET_LAP])).rows[0].status))).toBe('assigned');

    await asUser(db, U_A_EMP, async () => {
      await db.query(`UPDATE public.onboarding_asset_allocations SET status = 'acknowledged' WHERE id = $1::uuid`, [allocId]);
    });
    await asUser(db, U_A_HR, async () => {
      await db.query(`SELECT public.return_onboarding_asset($1::uuid)`, [allocId]);
    });
    expect((await asService(db, async () => (await db.query(`SELECT status FROM public.it_assets WHERE id = $1::uuid`, [ASSET_LAP])).rows[0].status))).toBe('in_stock');

    // Custom editable probation (2 months) + welcome resend
    const updatedProb = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT public.update_onboarding_probation($1::uuid, '2027-01-15', 2, 'months', NULL, NULL) AS r`, [onbId])).rows[0].r
    );
    expect(updatedProb.probation_value).toBe(2);
    expect(updatedProb.probation_end_date).toBe('2027-03-15');

    await asUser(db, U_A_HR, async () => {
      await db.query(
        `SELECT public.update_onboarding_welcome($1::uuid, 'Updated Welcome!', '2027-01-15', '11:00 AM IST', 'https://meet.example/v2', $2::uuid, 'Updated handbook', '[{"time":"11:00 AM","title":"Kickoff","owner":"HR"}]'::jsonb, TRUE)`,
        [onbId, U_A_HR]
      );
    });
    const resendCount = await asUser(db, U_A_HR, async () =>
      (await db.query(`SELECT welcome_resend_count FROM public.hr_onboarding WHERE id = $1::uuid`, [onbId])).rows[0].welcome_resend_count
    );
    expect(resendCount).toBe(1);
  });
});
