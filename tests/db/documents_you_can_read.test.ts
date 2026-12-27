import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asService, asUser, createAtlasTestDb, seedAuthUser } from '../helpers/pgHarness';

const id = (n: number) => `75757575-7575-4757-8757-00000000000${n}`;
const HR = id(1), ANYA = id(2), RAVI = id(3), GUEST = id(4);

/** Policies and papers that can be read, confirmed once and not changed (075). */
describe('documents you can read (075)', () => {
  let db: PGlite;
  const as = async (who: string, sql: string, p: unknown[] = []) => (await asUser(db, who, () => db.query<any>(sql, p))).rows;
  const root = async (sql: string, p: unknown[] = []) => (await asService(db, () => db.query<any>(sql, p))).rows;
  const told = async (who: string) => (await root(`SELECT title FROM public.notifications WHERE user_id = $1 AND type = 'document_to_read' ORDER BY created_at`, [who])).map((n) => n.title);

  beforeAll(async () => {
    db = await createAtlasTestDb();
    for (const [i, name, role] of [[HR, 'Hema HR', 'hr'], [ANYA, 'Anya Rao', 'employee'], [RAVI, 'Ravi Das', 'employee'], [GUEST, 'Gita Guest', 'guest']]) await seedAuthUser(db, { id: i, email: `${i}@d.in`, name, role: role as any });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('tells staff once when there is really something to read, and again for a new version', async () => {
    const [doc] = await as(HR, `INSERT INTO public.company_documents (title, summary, requires_ack) VALUES ('Travel rules', 'Short', TRUE) RETURNING id`);
    expect(await told(ANYA)).toEqual([]); // only a summary so far
    await as(HR, `UPDATE public.company_documents SET body = '## Trains' || chr(10) || 'Book AC three tier.' WHERE id = $1`, [doc.id]);
    await as(HR, `UPDATE public.company_documents SET summary = 'Shorter' WHERE id = $1`, [doc.id]);
    expect(await told(ANYA)).toEqual(['Please read: Travel rules']);
    expect(await told(GUEST)).toEqual([]);
    expect(await told(HR)).toEqual([]); // wrote it
    await as(ANYA, `INSERT INTO public.document_acknowledgements (company_doc_id, user_id, version, acknowledged_at) VALUES ($1, $2, 1, '2020-01-01')`, [doc.id, ANYA]);
    expect((await as(ANYA, `SELECT acknowledged_at > NOW() - INTERVAL '1 minute' AS now FROM public.document_acknowledgements WHERE company_doc_id = $1`, [doc.id]))[0].now).toBe(true);
    await as(HR, `UPDATE public.company_documents SET version = 2 WHERE id = $1`, [doc.id]);
    expect(await told(ANYA)).toHaveLength(2);
    await expect(as(RAVI, `INSERT INTO public.document_acknowledgements (company_doc_id, user_id, version) VALUES ($1, $2, 1)`, [doc.id, RAVI])).rejects.toThrow(/has changed/);
    await expect(as(ANYA, `UPDATE public.company_documents SET body = 'x' WHERE id = $1 RETURNING id`, [doc.id])).resolves.toEqual([]);
    expect((await as(ANYA, `SELECT snippet FROM public.search_echo_knowledge('three tier', 5)`)).length).toBeGreaterThan(0);
  });

  it('a paper opens for its person and HR only, and can be confirmed but not changed', async () => {
    const [file] = await as(HR, `INSERT INTO public.files (name, storage_path, file_type, size_bytes, folder, permissions, owner_id) VALUES ('letter.pdf', 'uploads/letter.pdf', 'application/pdf', 10, 'HR papers', 'Confidential', $1) RETURNING id`, [HR]);
    expect(await as(ANYA, `SELECT id FROM public.files WHERE id = $1`, [file.id])).toHaveLength(0);
    const [paper] = await as(HR, `INSERT INTO public.hr_documents (user_id, title, category, mandatory, body, file_id) VALUES ($1, 'New contract', 'Contract', TRUE, 'Read me', $2) RETURNING id`, [ANYA, file.id]);
    expect(await told(ANYA)).toContain('HR sent you a document: New contract');
    expect(await as(ANYA, `SELECT id FROM public.files WHERE id = $1`, [file.id])).toHaveLength(1);
    expect(await as(RAVI, `SELECT id FROM public.files WHERE id = $1`, [file.id])).toHaveLength(0);
    expect(await as(RAVI, `SELECT id FROM public.hr_documents WHERE id = $1`, [paper.id])).toHaveLength(0);
    for (const change of [`body = 'I get double pay'`, `file_id = NULL`, `version = 9`]) await expect(as(ANYA, `UPDATE public.hr_documents SET ${change}, status = 'acknowledged' WHERE id = $1`, [paper.id])).rejects.toThrow(/only acknowledge/);
    const [first] = await as(ANYA, `UPDATE public.hr_documents SET status = 'acknowledged', acknowledged_at = '2020-01-01' WHERE id = $1 RETURNING acknowledged_at`, [paper.id]);
    expect(new Date(first.acknowledged_at).getFullYear()).toBeGreaterThan(2020);
    const [again] = await as(ANYA, `UPDATE public.hr_documents SET status = 'acknowledged' WHERE id = $1 RETURNING acknowledged_at`, [paper.id]);
    expect(again.acknowledged_at).toEqual(first.acknowledged_at);
    await expect(as(ANYA, `INSERT INTO public.hr_documents (user_id, title, category) VALUES ($1, 'Mine', 'Contract')`, [ANYA])).rejects.toThrow(/row-level security/);
  });

  it('the time is saved when HR confirms a paper of their own', async () => {
    const [paper] = await as(HR, `INSERT INTO public.hr_documents (user_id, title, category, body) VALUES ($1, 'My letter', 'Contract', 'Text') RETURNING id`, [HR]);
    expect((await as(HR, `UPDATE public.hr_documents SET status = 'acknowledged' WHERE id = $1 RETURNING acknowledged_at`, [paper.id]))[0].acknowledged_at).toBeTruthy();
  });
});
