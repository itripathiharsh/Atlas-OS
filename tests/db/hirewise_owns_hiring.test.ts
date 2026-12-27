import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createAtlasTestDb, asUser, asService, seedAuthUser } from '../helpers/pgHarness';
import type { CandidateStage } from '../../src/lib/hiringPipeline';

const ORG = '00000000-0000-4000-8000-000000000001';
const ADMIN = '99999999-0000-4000-8000-000000000001';
const HR = '99999999-0000-4000-8000-000000000002';
const EMP = '99999999-0000-4000-8000-000000000004';
const CAND = '99999999-0000-4000-8000-000000000501';
const STAGES: CandidateStage[] = ['applied', 'screening', 'technical', 'offer', 'hired', 'rejected', 'withdrawn'];
// One step forward, one back to fix a mistake, out at any time (but nobody is rejected after saying yes), and back in at screening.
const MOVES: Record<CandidateStage, CandidateStage[]> = {
  applied: ['screening', 'rejected', 'withdrawn'],
  screening: ['applied', 'technical', 'rejected', 'withdrawn'],
  technical: ['screening', 'offer', 'rejected', 'withdrawn'],
  offer: ['technical', 'hired', 'rejected', 'withdrawn'],
  hired: ['offer', 'withdrawn'],
  rejected: ['screening'],
  withdrawn: ['screening'],
};

describe('Hiring belongs to Hirewise (001..060)', () => {
  let db: PGlite;
  const setHirewise = (on: boolean) => asUser(db, ADMIN, async () => { await db.query(`SELECT public.set_addon_enabled('hirewise', $1)`, [on]); });
  const visible = (who: string, table: string) => asUser(db, who, async () => (await db.query(`SELECT id FROM public.${table}`)).rows.length);

  beforeAll(async () => {
    db = await createAtlasTestDb(60);
    await asService(db, async () => {
      await seedAuthUser(db, { id: ADMIN, email: 'admin@hw.test', name: 'Admin', role: 'admin', orgId: ORG });
      await seedAuthUser(db, { id: HR, email: 'hr@hw.test', name: 'HR', role: 'hr', orgId: ORG });
      await seedAuthUser(db, { id: EMP, email: 'emp@hw.test', name: 'Employee', role: 'employee', orgId: ORG });
      await db.query(`INSERT INTO public.job_openings (organisation_id, title, department, location) VALUES ($1::uuid, 'Designer', 'Design', 'Pune')`, [ORG]);
      await db.query(`INSERT INTO public.candidates (id, organisation_id, name, email, role_title) VALUES ($1::uuid, $2::uuid, 'Asha', 'asha@example.com', 'Designer')`, [CAND, ORG]);
    });
  }, 60000);

  afterAll(async () => { if (db) await db.close(); });

  it('hides hiring data while Hirewise is off, and keeps it for when it is on', async () => {
    await setHirewise(false);
    expect(await visible(HR, 'candidates')).toBe(0);
    expect(await visible(HR, 'job_openings')).toBe(0);
    await expect(asUser(db, HR, () => db.query(`INSERT INTO public.job_openings (title, department, location) VALUES ('X', 'Y', 'Z')`))).rejects.toThrow();

    await setHirewise(true);
    expect(await visible(HR, 'candidates')).toBe(1);
    expect(await visible(HR, 'job_openings')).toBe(1);
    expect(await visible(EMP, 'candidates')).toBe(0);
    expect(await visible(EMP, 'job_openings')).toBe(1);
  });

  it('only allows sensible steps while Hirewise is not connected', async () => {
    await setHirewise(true);
    for (const from of STAGES) {
      for (const to of STAGES.filter((s) => s !== from)) {
        await asService(db, async () => {
          await db.query(`ALTER TABLE public.candidates DISABLE TRIGGER trg_candidate_stage_flow`);
          await db.query(`UPDATE public.candidates SET stage = $1 WHERE id = $2::uuid`, [from, CAND]);
          await db.query(`ALTER TABLE public.candidates ENABLE TRIGGER trg_candidate_stage_flow`);
        });
        const allowed = await asUser(db, HR, () => db.query(`UPDATE public.candidates SET stage = $1 WHERE id = $2::uuid`, [to, CAND])).then(() => true, () => false);
        expect(`${from}>${to}:${allowed}`).toBe(`${from}>${to}:${MOVES[from].includes(to)}`);
      }
    }
  });
});
