/** Sample requirements and comments for the made-up demo partners. */
const SAMPLES = {
  'Sahyadri Cloud Pvt. Ltd.': {
    by: 'priya.nair@atlas.dev',
    asks: [
      ['requirement', 'All data stays in India', 'Mumbai for the live system, Hyderabad for backups.', 'done', null],
      ['change', 'Move nightly backups to Hyderabad', 'They will do it on a weekend. We need to test one restore after it.', 'agreed', 18],
      ['change', 'Allow two more office IP addresses', 'For the new Pune office.', 'open', 9],
    ],
    said: ['Nikhil says the renewal price stays the same if we sign before March.'],
  },
  'Kavach Security Labs': {
    by: 'admin@atlas.dev',
    asks: [
      ['requirement', 'A test system with sample data', 'They must not touch real employee records during the audit.', 'open', 12],
      ['requirement', 'NDA signed by both sides', '', 'agreed', 6],
    ],
    said: ['They asked for two weeks in January. The payroll team is free only after the 10th.'],
  },
  'Arogya Group Health': {
    by: 'nisha.menon@atlas.dev',
    asks: [['requirement', 'Cover for parents without a waiting period', 'This is what most people asked for last year.', 'open', 15]],
    said: [],
  },
};

/** Runs once: if anyone has written anything about a partner, it adds nothing. */
export async function fillDemoPartners(db) {
  const { rows } = await db.query('SELECT (SELECT count(*) FROM public.partner_requirements)::int + (SELECT count(*) FROM public.partner_comments)::int AS n');
  if (rows[0].n > 0) return;
  for (const [name, { by, asks, said }] of Object.entries(SAMPLES)) {
    const partner = (await db.query('SELECT id, organisation_id FROM public.partners WHERE name = $1 LIMIT 1', [name])).rows[0];
    if (!partner) continue;
    const author = (await db.query(`SELECT id FROM public.profiles WHERE organisation_id = $1 AND account_status = 'active' ORDER BY (email = $2) DESC, (role = 'super_admin') DESC LIMIT 1`, [partner.organisation_id, by])).rows[0];
    for (const [kind, title, details, status, inDays] of asks) {
      await db.query(`INSERT INTO public.partner_requirements (organisation_id, partner_id, kind, title, details, status, due_date, created_by, created_at) VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, CURRENT_DATE + $7::int, $8, NOW() - interval '6 days')`, [partner.organisation_id, partner.id, kind, title, details, status, inDays, author.id]);
    }
    for (const body of said) await db.query(`INSERT INTO public.partner_comments (organisation_id, partner_id, body, author_id, created_at) VALUES ($1, $2, $3, $4, NOW() - interval '2 days')`, [partner.organisation_id, partner.id, body, author.id]);
  }
}
