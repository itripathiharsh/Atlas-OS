/** Sample job descriptions for the made-up demo company. */
const JOBS = {
  'Senior Backend Engineer (Go)': { manager: 'priya.nair@atlas.dev', pay: '₹32–45 LPA', text: `You will build the payroll engine that works out salaries, PF, ESI and TDS for every customer.

## What you will do
- Own the services that run payroll at the end of the month
- Make long runs faster and safe to repeat
- Review code and help two younger engineers grow

## What we look for
- Five years or more of backend work, with Go or a similar language
- Good with Postgres and queues
- You explain hard things in simple words` },
  'HR Business Partner': { manager: 'meera.iyer@atlas.dev', pay: '₹14–20 LPA', text: `You will be the person our Chennai teams go to for anything about people.

## What you will do
- Help managers with reviews, growth plans and difficult conversations
- Run joining and leaving for the Chennai office
- Keep leave, attendance and policies fair and clear

## What we look for
- Four years or more in HR, some of it with product or engineering teams
- Comfortable in Tamil and English
- You listen first` },
  'Product Designer': { manager: 'ananya.deshpande@atlas.dev', pay: '₹18–26 LPA', text: `You will design the screens employees use every day: leave, payslips, documents and more.

## What you will do
- Turn messy HR rules into simple screens
- Test ideas with real employees, on phones too
- Look after our shared design parts

## What we look for
- Three years or more of product design
- A portfolio that shows how you think, not only the final picture
- You care about small screens and slow internet` },
};

/** Fills in jobs that have no description yet. Leaves alone anything HR has written, so it can run every time the demo starts. */
export async function fillDemoHiring(db) {
  for (const [title, { manager, pay, text }] of Object.entries(JOBS)) {
    await db.query(`UPDATE public.job_openings SET description = $2, pay_range = COALESCE(pay_range, $3), type = split_part(type, ' · ', 1),
      hiring_manager_id = COALESCE(hiring_manager_id, (SELECT id FROM public.profiles WHERE email = $4)) WHERE title = $1 AND description IS NULL`, [title, text, pay, manager]);
  }
  // One referral on its way, so the page shows what following one looks like.
  await db.query(`UPDATE public.candidates SET referred_by = (SELECT id FROM public.profiles WHERE email = 'karthik.s@atlas.dev'), note = 'We worked together for two years. Calm in a crisis and writes clear code.'
    WHERE email = 'rahul.verma@example.com' AND referred_by IS NULL AND note IS NULL`);
}
