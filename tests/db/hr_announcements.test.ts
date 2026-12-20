import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const ORG_A = '00000000-0000-4000-8000-000000000001';
const ORG_B = '00000000-0000-4000-8000-000000000002';
const HR_A = '10000000-0000-4000-8000-000000000561';
const EMP_A = '10000000-0000-4000-8000-000000000562';
const HR_B = '20000000-0000-4000-8000-000000000569';

describe('HR Announcements RBAC & Tenant Isolation (056)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createAtlasTestDb(57);
    await asService(db, async () => {
      await db.query(`INSERT INTO public.organisations (id, name, slug) VALUES ($1, 'Beta Ann Org', 'beta-ann-org') ON CONFLICT DO NOTHING`, [ORG_B]);
      await seedAuthUser(db, { id: HR_A, email: 'hr56@a.local', name: 'HR A', role: 'hr', orgId: ORG_A });
      await seedAuthUser(db, { id: EMP_A, email: 'emp56@a.local', name: 'Emp A', role: 'employee', orgId: ORG_A });
      await seedAuthUser(db, { id: HR_B, email: 'hr56@b.local', name: 'HR B', role: 'hr', orgId: ORG_B });
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('allows HR to post announcements, blocks employees, and isolates Org B', async () => {
    const ins = await asUser(db, HR_A, () =>
      db.query(
        `INSERT INTO public.announcements (organisation_id, author_id, title, content, category, priority)
         VALUES ($1, $2, 'Holiday Circular', 'Office closed Friday.', 'HR', 'normal') RETURNING id`,
        [ORG_A, HR_A]
      ),
      ORG_A
    );
    expect(ins.rows.length).toBe(1);

    // Employee can read own org announcement but cannot insert
    const seen = await asUser(db, EMP_A, () => db.query(`SELECT id FROM public.announcements WHERE id = $1`, [ins.rows[0].id]), ORG_A);
    expect(seen.rows.length).toBe(1);
    await expect(
      asUser(db, EMP_A, () =>
        db.query(
          `INSERT INTO public.announcements (organisation_id, author_id, title, content, category, priority)
           VALUES ($1, $2, 'Unauthorized', 'Nope', 'General', 'normal')`,
          [ORG_A, EMP_A]
        ),
        ORG_A
      )
    ).rejects.toThrow();

    // Org B HR cannot see Org A announcement
    const cross = await asUser(db, HR_B, () => db.query(`SELECT id FROM public.announcements WHERE id = $1`, [ins.rows[0].id]), ORG_B);
    expect(cross.rows.length).toBe(0);

    // HR CAN broadcast announcement notification to same-org active employee
    const notif = await asUser(db, HR_A, () =>
      db.query(
        `SELECT public.send_notification($1::uuid, 'New announcement: Holiday Circular', 'Office closed Friday.', '/announcement/' || $2, 'announcement', 'announcement', $2, 'ann:' || $2 || ':' || $1) AS id`,
        [EMP_A, ins.rows[0].id]
      ),
      ORG_A
    );
    expect(notif.rows[0].id).toBeTruthy();

    // Employee CANNOT broadcast announcement notifications
    await expect(
      asUser(db, EMP_A, () =>
        db.query(
          `SELECT public.send_notification($1::uuid, 'Spam', 'Nope', '/', 'announcement', 'announcement', 'x', NULL)`,
          [HR_A]
        ),
        ORG_A
      )
    ).rejects.toThrow(/Not authorized to broadcast announcements/);

    // HR in Org A CANNOT send announcement notification to user in Org B
    await expect(
      asUser(db, HR_A, () =>
        db.query(
          `SELECT public.send_notification($1::uuid, 'Cross org', 'Nope', '/', 'announcement', 'announcement', 'x', NULL)`,
          [HR_B]
        ),
        ORG_A
      )
    ).rejects.toThrow(/another organisation/);
  });
});
