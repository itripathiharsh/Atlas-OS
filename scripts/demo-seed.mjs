/**
 * Fills the local database with a made-up customer, "Your Company Pvt. Ltd." (a placeholder for whoever is being shown Atlas).
 * Finished history is loaded directly. Anything a person still has to act on (leave, expenses,
 * overtime, corrections, payroll) goes through the real database rules, so approvals and payslips
 * behave exactly as they do in production.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { runnerImport } from 'vite';

const ORG = '00000000-0000-4000-8000-000000000001';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toUuid = (id) => {
  if (UUID.test(id)) return id;
  const h = crypto.createHash('sha1').update(`atlas-demo:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return localDate(d); };
const ago = (n) => new Date(Date.now() - n * 86400_000).toISOString();
/** Same answer every time for the same words, between 0 and 1. */
const steady = (s) => crypto.createHash('sha1').update(s).digest().readUInt32BE(0) / 2 ** 32;
const hhmm = (mins) => `${pad(Math.floor(mins / 60))}:${pad(Math.round(mins % 60))}`;

// Basic, HRA, allowances per month.
const PAY = {
  'u-ceo-06': [220000, 110000, 120000], 'u-admin-01': [200000, 100000, 110000], 'u-ops-13': [70000, 35000, 25000], 'u-hr-02': [95000, 47500, 42500],
  'u-mgr-07': [140000, 70000, 70000], 'u-eng-03': [125000, 62500, 52500], 'u-des-04': [90000, 45000, 35000], 'u-int-05': [25000, 10000, 5000],
  'u-eng-08': [110000, 55000, 45000], 'u-ta-09': [55000, 27500, 17500], 'u-fin-10': [80000, 40000, 30000], 'u-gtm-11': [100000, 50000, 50000], 'u-eng-12': [75000, 37500, 27500],
};
const LAST4 = { 'u-admin-01': '4821', 'u-hr-02': '7710', 'u-int-05': '3092' };

export async function seedDemo(db, root) {
  const { module } = await runnerImport(path.join(root, 'src/lib/mockSeedIndia.ts'));
  const seed = module.buildSeedDb();
  for (const derived of ['employees', 'payroll_runs', 'payroll_run_items', 'payslips', 'employee_salary_assignments', 'leave_balances', 'intern_plans', 'intern_daily_logs']) delete seed[derived];

  const base = seed.profiles.find((p) => p.id === 'u-ta-09');
  seed.profiles.push(
    { ...base, id: 'u-ops-13', email: 'nisha.menon@atlas.dev', name: 'Nisha Menon', role: 'admin', title: 'Office & IT Administrator', manager_id: 'u-ceo-06', location: 'Bengaluru, Karnataka', phone: '+91 98450 77120', joined_date: '2024-02-05', status_text: 'Laptop refresh week', bio: 'Keeps the office, access and devices running.', skills: ['IT Admin', 'Vendor Management'] },
    { ...base, id: 'u-guest-14', email: 'nikhil@sahyadricloud.example', name: 'Nikhil Bhat', role: 'guest', title: 'Account Director, Sahyadri Cloud', manager_id: null, department_id: null, team_id: null, location: 'Mumbai, Maharashtra', phone: null, joined_date: null, status_text: 'Partner', bio: 'Partner contact for hosting.', skills: [] }
  );
  // The guest was invited to exactly one project.
  seed.project_members.push({ project_id: 'p-soc2-audit', user_id: 'u-guest-14', role: 'Partner' });

  // Everyone has something on their plate, so My Work and the intern page are not empty.
  const T = seed.tasks[0];
  for (const [i, [who, by, project, title, description, status, priority, due]] of [
    ['u-int-05', 'u-eng-03', 'p-atlas-core', 'Payslip PDF: match the salary register layout', 'Compare three December payslips with the register and fix the columns that differ.', 'in_progress', 'high', 0],
    ['u-int-05', 'u-eng-03', 'p-atlas-core', 'Write tests for the PDF export', 'Cover long names, zero LOP and the new tax regime.', 'todo', 'medium', 3],
    ['u-int-05', 'u-hr-02', 'p-hrms-suite', 'Finish the personal data course', 'It is part of your joining checklist.', 'todo', 'medium', 5],
    ['u-eng-12', 'u-mgr-07', 'p-hrms-suite', 'Cut the dashboard to three requests', 'Load the summary in one call and the lists after it.', 'in_progress', 'high', 2],
    ['u-eng-12', 'u-mgr-07', 'p-hrms-suite', 'Fix date filter on the leave report', 'The filter skips the last day of the month.', 'review', 'medium', 0],
    ['u-fin-10', 'u-ceo-06', 'p-atlas-core', 'File 24Q for October to December', 'Pull TDS totals from the three payroll runs.', 'todo', 'high', 9],
    ['u-gtm-11', 'u-ceo-06', 'p-hrms-suite', 'Prepare the CA firms partner list for January', 'Twenty firms in Gurugram and Pune, with a contact for each.', 'in_progress', 'medium', 4],
    ['u-mgr-07', 'u-admin-01', 'p-hrms-suite', 'Write H1 reviews for the team', 'Two of three are waiting for your part.', 'in_progress', 'high', 5],
    ['u-ceo-06', 'u-admin-01', 'p-soc2-audit', 'Read the DPDP readiness summary', 'Two pages, before the board review.', 'todo', 'medium', 2],
    ['u-ops-13', 'u-ceo-06', 'p-soc2-audit', 'Collect the four oldest laptops', 'Wipe them and move them to stock.', 'todo', 'medium', 6],
  ].entries()) {
    if (!seed.project_members.some((m) => m.project_id === project && m.user_id === who)) seed.project_members.push({ project_id: project, user_id: who, role: 'Contributor' });
    seed.tasks.push({ ...T, id: `task-demo-${i}`, assignee_id: who, creator_id: by, project_id: project, title, description, status, priority, due_date: inDays(due), tags: [], created_at: ago(4), updated_at: ago(1) });
  }

  const pendingLeave = seed.leave_requests.filter((l) => l.status === 'pending');
  seed.leave_requests = seed.leave_requests.filter((l) => l.status !== 'pending').map((l) => ({ ...l, leave_type_code: l.leave_type }));
  const pendingClaims = [
    ['u-des-04', 'Pune to Bengaluru flight for design sprint', 'travel', 6840, 3], ['u-gtm-11', 'Partner dinner with CA firms, Gurugram', 'food', 9320, 2],
    ['u-int-05', 'Metro card top-up for office days', 'conveyance', 500, 1],
  ];
  delete seed.expense_claims;
  seed.partners = seed.partners.map((p) => ({ ...p, status_text: p.notes, next_action: p.next_step, next_action_date: inDays(20), partnership_priority: p.priority === 'high' ? 'High' : 'Medium' }));

  const staff = seed.profiles.filter((p) => p.role !== 'guest');
  const has = (table, user, key = 'user_id') => seed[table].some((r) => r[key] === user);

  for (const p of staff) {
    if (!has('hr_documents', p.id)) {
      seed.hr_documents.push(
        { id: `hrd-${p.id}-1`, user_id: p.id, title: 'Appointment letter', category: 'Contract', status: 'acknowledged', mandatory: true, updated_at: p.joined_date },
        { id: `hrd-${p.id}-2`, user_id: p.id, title: 'POSH policy acknowledgement 2026', category: 'Policy', status: steady(p.id) > 0.5 ? 'acknowledged' : 'pending_signature', mandatory: true, updated_at: p.joined_date > '2026-11-15' ? p.joined_date : '2026-11-15' },
        { id: `hrd-${p.id}-3`, user_id: p.id, title: 'Form 12BB investment declaration', category: 'Tax', status: 'pending_signature', mandatory: true, updated_at: inDays(-2) }
      );
    }
    if (!has('performance_goals', p.id, 'owner_id')) {
      const goals = {
        'u-ceo-06': 'Close the Series A round', 'u-ops-13': 'Replace every laptop older than four years', 'u-mgr-07': 'Two senior engineers ready to lead projects',
        'u-des-04': 'Ship payslip v3 designs', 'u-int-05': 'Finish the payslip PDF export', 'u-eng-08': 'Form 16 Part B generated without manual edits',
        'u-ta-09': 'Fill the Senior Backend role in 45 days', 'u-fin-10': 'File Q3 24Q before the due date', 'u-eng-12': 'Cut dashboard load time to under two seconds',
      };
      seed.performance_goals.push({ id: `okr-${p.id}`, owner_id: p.id, title: goals[p.id] || 'Quarterly goal', cycle: 'Q3 FY27', scope: 'Individual', progress: 35 + Math.round(steady(`g${p.id}`) * 55), status: steady(`g${p.id}`) < 0.15 ? 'at_risk' : 'on_track', key_results: [] });
    }
    if (!has('performance_reviews', p.id, 'employee_id') && p.manager_id) {
      seed.performance_reviews.push({ id: `rev-${p.id}`, employee_id: p.id, reviewer_id: p.manager_id, cycle: 'H1 FY27 review', self_status: 'submitted', manager_status: 'in_review', rating: 'Pending calibration', due_date: inDays(6) });
    }
  }

  // Goals the whole company shares, and one per team.
  const G = { cycle: 'Q3 FY27', status: 'on_track', key_results: [] };
  seed.performance_goals.push(
    { ...G, id: 'okr-co-1', owner_id: 'u-ceo-06', title: 'Run payroll for 50 paying companies', scope: 'Company', goal_level: 'organisation', progress: 72, key_results: ['50 companies live', 'Every salary paid by the last working day'] },
    { ...G, id: 'okr-co-2', owner_id: 'u-ceo-06', title: 'Be ready for the DPDP Act before April', scope: 'Company', goal_level: 'organisation', progress: 48, key_results: ['Every personal data field has a purpose', 'One breach drill done'] },
    { ...G, id: 'okr-team-1', owner_id: 'u-mgr-07', title: 'No payroll bug open for more than two days', scope: 'Engineering', goal_level: 'team', progress: 64 },
  );

  // Finished work, so project progress is not zero.
  for (const [i, [project, who, title]] of [
    ['p-atlas-core', 'u-eng-08', 'Slabs for the new tax regime'], ['p-atlas-core', 'u-eng-08', 'EPF and ESI rules'], ['p-atlas-core', 'u-des-04', 'Payslip layout'], ['p-atlas-core', 'u-eng-12', 'Payroll run screen'],
    ['p-atlas-core', 'u-fin-10', 'Check October totals with the CA'], ['p-atlas-core', 'u-eng-08', 'HDFC bank file'], ['p-atlas-core', 'u-admin-01', 'Professional tax by state'],
    ['p-hrms-suite', 'u-hr-02', 'Agree the appraisal dates'], ['p-hrms-suite', 'u-eng-12', 'Self review form'], ['p-hrms-suite', 'u-ta-09', 'Rating guide for managers'], ['p-hrms-suite', 'u-hr-02', 'Tell everyone the timeline'],
    ['p-hrms-suite', 'u-mgr-07', 'Pick reviewers'], ['p-hrms-suite', 'u-eng-12', 'Review reminders'], ['p-hrms-suite', 'u-hr-02', 'Increment letter template'], ['p-hrms-suite', 'u-ta-09', 'Train new managers'],
    ['p-soc2-audit', 'u-eng-03', 'List every place we keep personal data'], ['p-soc2-audit', 'u-eng-03', 'Write the breach plan'],
  ].entries()) seed.tasks.push({ ...seed.tasks[0], id: `task-done-${i}`, project_id: project, assignee_id: who, creator_id: 'u-admin-01', title, description: '', status: 'completed', priority: 'medium', due_date: inDays(-6 - i), tags: [], created_at: ago(40), updated_at: ago(6 + i) });

  const dayOff = (day) => [0, 6].includes(new Date(`${day}T00:00:00`).getDay()) || seed.holidays.some((h) => h.holiday_date === day);
  const workdayBack = (n) => { let back = 0; while (n > 0) if (!dayOff(inDays(-++back))) n--; return inDays(-back); };
  // Nobody asks for leave on a day that is already off.
  for (const l of pendingLeave) {
    const next = (day) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + 1); return localDate(d); };
    while (dayOff(l.start_date)) l.start_date = next(l.start_date);
    if (l.end_date < l.start_date) l.end_date = l.start_date;
    l.total_days = Math.round((new Date(l.end_date) - new Date(l.start_date)) / 86400_000) + 1;
  }

  // Seven weeks of attendance, working days only. Today's entries come from the shared demo data.
  const onLeave = (user, day) => seed.leave_requests.some((l) => l.user_id === user && l.status === 'approved' && l.start_date <= day && l.end_date >= day);
  const officeOf = new Map(seed.attendance_logs.filter((l) => l.work_date === inDays(0)).map((l) => [l.user_id, l.location]));
  // Nobody has clocked in on a holiday, or at a time that has not come yet.
  const clock = hhmm(new Date().getHours() * 60 + new Date().getMinutes());
  seed.attendance_logs = seed.attendance_logs.filter((l) => l.work_date === inDays(0) && !dayOff(l.work_date) && l.clock_in <= clock);
  for (const l of seed.attendance_logs) {
    const [h, m] = l.clock_in.split(':').map(Number);
    l.late_minutes = Math.max(0, h * 60 + m - 585);
    l.attendance_status = l.late_minutes ? 'late' : 'present';
  }
  for (const p of staff) {
    const city = officeOf.get(p.id) || `${p.location.split(',')[0]} office`;
    for (let back = 1; back <= 49; back++) {
      const d = new Date();
      d.setDate(d.getDate() - back);
      const day = localDate(d);
      if (dayOff(day) || (p.joined_date && day < p.joined_date) || onLeave(p.id, day)) continue;
      const a = steady(`${p.id}${day}in`);
      const b = steady(`${p.id}${day}out`);
      const start = 9 * 60 + 5 + Math.round(a * 42) + (a > 0.92 ? 25 : 0);
      const worked = 8 * 60 + 10 + Math.round(b * 95);
      const mode = steady(`${p.id}${day}mode`);
      seed.attendance_logs.push({
        id: `att-${p.id}-${day}`, user_id: p.id, work_date: day, clock_in: hhmm(start), clock_out: hhmm(start + worked), hours_worked: Math.round(worked / 6) / 10,
        work_mode: mode > 0.92 ? 'focus' : mode > 0.62 ? 'remote' : 'office', status: 'completed', location: mode > 0.62 && mode <= 0.92 ? p.location : city,
        attendance_status: start > 585 ? 'late' : 'present', late_minutes: Math.max(0, start - 585),
      });
    }
  }

  for (const p of staff.filter((s) => !has('notifications', s.id))) {
    seed.notifications.push({ id: `n-${p.id}`, user_id: p.id, title: 'Investment proofs are due soon', subtitle: 'Upload 80C, 80D and rent receipts before the window closes.', is_read: false, type: 'system', link_url: '/documents', created_at: ago(1) });
  }

  const columns = new Map();
  for (const r of (await db.query(`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public'`)).rows) {
    if (!columns.has(r.t)) columns.set(r.t, new Set());
    columns.get(r.t).add(r.c);
  }
  // Every id in the shared demo data is a short name; the database needs UUIDs.
  const ids = new Set(Object.values(seed).flat().map((r) => r.id).filter(Boolean));
  const swap = (v) => (typeof v === 'string' && ids.has(v) ? toUuid(v) : v);
  const load = async (table, rows) => {
    const cols = columns.get(table);
    if (!cols || !rows.length) return;
    const clean = rows.map((r) => Object.fromEntries([...Object.entries(r).filter(([k]) => cols.has(k)).map(([k, v]) => [k, swap(v)]), ...(cols.has('organisation_id') ? [['organisation_id', ORG]] : [])]));
    const groups = new Map();
    for (const r of clean) { const k = Object.keys(r).sort().join(); groups.set(k, [...(groups.get(k) || []), r]); }
    for (const [k, group] of groups) {
      const list = k.split(',').map((c) => `"${c}"`).join(', ');
      await db.query(`INSERT INTO public."${table}" (${list}) SELECT ${list} FROM json_populate_recordset(NULL::public."${table}", $1::json) ON CONFLICT DO NOTHING`, [JSON.stringify(group)])
        .catch((e) => { throw new Error(`Demo data for ${table}: ${e.message}`); });
    }
  };

  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const actAs = (id) => db.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false), set_config('request.jwt.claim.org_id', $3, false)`, id ? [toUuid(id), 'authenticated', ORG] : ['', 'service_role', '']);

  // 1. People and finished history.
  // All or nothing, so a failed first start leaves no half-filled database behind.
  await db.exec(`BEGIN; SET LOCAL session_replication_role = replica;
    DELETE FROM public.teams; DELETE FROM public.departments; DELETE FROM public.channels; DELETE FROM public.holidays; DELETE FROM public.knowledge_categories;`);
  for (const p of seed.profiles) {
    await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1::uuid, $2, $3::jsonb)`, [toUuid(p.id), p.email, JSON.stringify({ name: p.name })]);
    await db.query(`INSERT INTO auth.local_credentials (user_id, email, password_hash) VALUES ($1::uuid, $2, 'demo')`, [toUuid(p.id), p.email]);
  }
  for (const [table, rows] of Object.entries(seed)) await load(table, rows);
  await db.query('UPDATE public.leave_requests SET working_days_count = public.calculate_leave_working_days(user_id, start_date, end_date) WHERE working_days_count IS NULL');
  // Triggers are off while this loads, so say here when the finished tasks were finished.
  await db.query("UPDATE public.tasks SET completed_at = updated_at WHERE status = 'completed' AND completed_at IS NULL");
  await db.exec('SET LOCAL session_replication_role = origin;');

  // 2. The company, employment records and pay.
  await db.query(`UPDATE public.organisations SET name = 'Your Company Pvt. Ltd.', industry = 'Software', size_band = '1-50', state = 'KA', city = 'Bengaluru', address = '100 Feet Road, Indiranagar, Bengaluru 560038' WHERE id = $1::uuid`, [ORG]);
  const entity = (await one(`INSERT INTO public.legal_entities (organisation_id, name, legal_name, code, state, city, is_primary) VALUES ($1::uuid, 'Your Company', 'Your Company Pvt. Ltd.', 'YCO', 'KA', 'Bengaluru', TRUE) RETURNING id`, [ORG])).id;
  const branch = (await one(`INSERT INTO public.branches (organisation_id, legal_entity_id, name, code, city, state) VALUES ($1::uuid, $2::uuid, 'Bengaluru HQ', 'BLR', 'Bengaluru', 'KA') RETURNING id`, [ORG, entity])).id;
  await db.query(`UPDATE public.profiles SET branch_id = $1::uuid, legal_entity_id = $2::uuid WHERE role <> 'guest' AND organisation_id = $3::uuid`, [branch, entity, ORG]);
  for (const [i, p] of staff.entries()) {
    const emp = (await one(
      `INSERT INTO public.employees (organisation_id, profile_id, employee_code, legal_entity_id, branch_id, department_id, team_id, manager_id, joining_date, employment_type, lifecycle_status)
       SELECT $1::uuid, p.id, $3, $4::uuid, $5::uuid, p.department_id, p.team_id, p.manager_id, p.joined_date, $6, $7 FROM public.profiles p WHERE p.id = $2::uuid
       ON CONFLICT (profile_id) DO UPDATE SET joining_date = EXCLUDED.joining_date, employment_type = EXCLUDED.employment_type RETURNING id`,
      [ORG, toUuid(p.id), `ATL-${String(i + 1).padStart(3, '0')}`, entity, branch, p.role === 'intern' ? 'intern' : 'full_time', p.role === 'intern' ? 'onboarding' : 'active']
    )).id;
    const [basic, hra, allowances] = PAY[p.id];
    await db.query(`INSERT INTO public.employee_salary_assignments (organisation_id, employee_id, annual_ctc, monthly_basic, monthly_hra, monthly_allowances, effective_from, reason) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, '2026-04-01', 'FY 2026-27 salary')`, [ORG, emp, (basic + hra + allowances) * 12, basic, hra, allowances]);
    const last4 = LAST4[p.id] || String(1000 + Math.floor(steady(`b${p.id}`) * 8999));
    await db.query(`INSERT INTO public.employee_bank_accounts (organisation_id, employee_id, account_holder_name, bank_name, account_number_masked, account_last4, ifsc_code, is_primary) VALUES ($1::uuid, $2::uuid, $3, 'HDFC Bank', $4, $5, 'HDFC0000001', TRUE)`, [ORG, emp, p.name, `XXXXXXXX${last4}`, last4]);
    await db.query(`INSERT INTO public.employee_statutory_ids (organisation_id, employee_id, pan_masked, uan_masked, tax_regime) VALUES ($1::uuid, $2::uuid, 'XXXXX0000X', 'XXXX-XXXX-0000', 'new') ON CONFLICT DO NOTHING`, [ORG, emp]);
    for (const [type, total] of [['annual', 18], ['casual', 8], ['sick', 10], ['unpaid', 0]]) {
      const used = (await one(`SELECT COALESCE(SUM(public.calculate_leave_working_days(user_id, start_date, end_date)), 0) AS n FROM public.leave_requests WHERE user_id = $1::uuid AND leave_type = $2::text::leave_type AND status = 'approved'`, [toUuid(p.id), type])).n;
      await db.query(`INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days) VALUES ($1::uuid, $2::uuid, $3, $4, $5, 0) ON CONFLICT DO NOTHING`, [ORG, toUuid(p.id), type, p.role === 'intern' ? total / 4 : total, used]);
    }
  }
  await db.query(`SELECT public.seed_org_defaults($1::uuid)`, [ORG]);
  for (const [type, days] of [['annual', 18], ['casual', 8], ['sick', 10]]) {
    await db.query(`UPDATE public.leave_policies SET active = FALSE WHERE organisation_id = $1::uuid AND leave_type_id IN (SELECT id FROM public.leave_types WHERE organisation_id = $1::uuid AND code = $2)`, [ORG, type]);
    await db.query(`INSERT INTO public.leave_policies (organisation_id, leave_type_id, name, accrual_frequency, annual_entitlement) SELECT $1::uuid, id, name, 'annual', $3 FROM public.leave_types WHERE organisation_id = $1::uuid AND code = $2`, [ORG, type, days]);
  }
  // Rohan runs finance, so expense claims reach him after the manager.
  await db.query(`INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id) SELECT $1::uuid, $2::uuid, id FROM public.roles WHERE organisation_id = $1::uuid AND code = 'finance_admin' ON CONFLICT DO NOTHING`, [ORG, toUuid('u-fin-10')]);
  for (const plugin of ['atlas_echo', 'atlas_learn', 'hirewise', 'employee_onboarding', 'payroll_expense_intel', 'people_intelligence', 'document_intelligence', 'performance_okrs', 'integration_hub']) {
    await db.query(`INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled) VALUES ($1::uuid, $2, TRUE) ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET enabled = TRUE`, [ORG, plugin]);
  }

  // Dev joined three weeks ago: HR has welcomed them and is waiting for their documents.
  const joining = toUuid('onb-1');
  await db.query(
    `UPDATE public.hr_onboarding SET stage = 'document_submission', probation_start_date = start_date, probation_end_date = (start_date + INTERVAL '6 months')::date, probation_status = 'in_probation',
       orientation_date = start_date, orientation_time = '10:00 AM IST', orientation_host_id = $2::uuid, welcome_sent_at = start_date::timestamptz - INTERVAL '1 day',
       welcome_message = 'Welcome to Atlas, Dev! Arjun is your buddy, so ask him anything. Please add your joining documents here when you get a moment.',
       handbook_summary = 'The general shift is 09:30 to 18:30 IST. Leave, attendance, expense and POSH policies are under Documents.' WHERE id = $1::uuid`,
    [joining, toUuid('u-hr-02')]
  );
  await db.query(`UPDATE public.hr_onboarding_items SET owner_role = CASE WHEN title ILIKE '%manager & buddy%' THEN 'hr' WHEN title ILIKE 'First %' THEN 'manager' ELSE 'employee' END WHERE onboarding_id = $1::uuid`, [joining]);
  await db.query(`INSERT INTO public.hr_onboarding_items (organisation_id, onboarding_id, title, completed, owner_role) VALUES ($1::uuid, $2::uuid, 'Set up your laptop and sign in to email', FALSE, 'employee')`, [ORG, joining]);
  await db.query(
    `INSERT INTO public.onboarding_documents (organisation_id, onboarding_id, user_id, doc_type, title, is_mandatory) VALUES
     ($1::uuid, $2::uuid, $3::uuid, 'pan', 'PAN card', TRUE), ($1::uuid, $2::uuid, $3::uuid, 'aadhaar', 'Aadhaar or address proof', TRUE), ($1::uuid, $2::uuid, $3::uuid, 'bank_details', 'Cancelled cheque or bank proof', TRUE),
     ($1::uuid, $2::uuid, $3::uuid, 'education', 'Degree or latest marksheet', TRUE), ($1::uuid, $2::uuid, $3::uuid, 'signed_company_doc', 'Signed offer letter', TRUE)`,
    [ORG, joining, toUuid('u-int-05')]
  );

  // 3. Company documents, learning and help desk.
  const category = async (table, code) => (await one(`SELECT id, name FROM public.${table} WHERE organisation_id = $1::uuid AND code = $2`, [ORG, code]));
  const handbook = (await category('document_categories', 'handbook')).id;
  for (const [title, summary, ack] of [
    ['Leave policy 2026', '18 earned, 8 casual and 10 sick days a year. A medical certificate is needed for sick leave beyond 2 days in a row.', true],
    ['Attendance and work from home', 'The general shift is 09:30 to 18:30 IST with a grace period. Missed punches are corrected from the Attendance page.', true],
    ['Expense policy', 'Claims go to your manager and then to finance. Attach a bill for anything above ₹500.', false],
    ['Prevention of sexual harassment (POSH)', 'How to raise a complaint, who sits on the Internal Committee, and how confidentiality is protected.', true],
  ]) await db.query(`INSERT INTO public.company_documents (organisation_id, category_id, title, summary, version, requires_ack, effective_date, created_by) VALUES ($1::uuid, $2::uuid, $3, $4, 1, $5, '2026-04-01', $6::uuid)`, [ORG, handbook, title, summary, ack, toUuid('u-hr-02')]);

  const benefits = (await category('document_categories', 'benefits')).id;
  for (const [title, summary] of [
    ['Group health insurance', '₹5 lakh family floater for you, your spouse, children and parents. Cashless at network hospitals.'],
    ['Learning budget', '₹50,000 a year for courses, books and conferences. Claim it from Expenses under Learning.'],
    ['Internet and mobile', 'Up to ₹1,500 for broadband and ₹1,000 for mobile every month, against bills.'],
  ]) await db.query(`INSERT INTO public.company_documents (organisation_id, category_id, title, summary, version, requires_ack, effective_date, created_by) VALUES ($1::uuid, $2::uuid, $3, $4, 1, FALSE, '2026-04-01', $5::uuid)`, [ORG, benefits, title, summary, toUuid('u-hr-02')]);

  const competencies = {};
  for (const [code, name] of [['security', 'Security awareness'], ['communication', 'Clear communication']]) {
    competencies[code] = (await one(`INSERT INTO public.perf_competencies (organisation_id, code, name, category, expected_level) VALUES ($1::uuid, $2, $3, 'Core', 3) ON CONFLICT (organisation_id, code) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [ORG, code, name])).id;
  }
  for (const u of ['u-int-05', 'u-eng-12']) await db.query(`INSERT INTO public.perf_competency_assessments (organisation_id, user_id, competency_id, assessor_id, current_level, expected_level) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1, 3)`, [ORG, toUuid(u), competencies.security, toUuid('u-mgr-07')]);
  for (const [title, description, code, mandatory, lessons] of [
    ['Protecting personal data', 'What the DPDP Act asks of us day to day.', 'security', true, [
      ['What counts as personal data', 'Names, phone numbers, PAN, bank details and anything that points to one person. If you are unsure, treat it as personal data.'],
      ['Sharing it safely', 'Share a link inside Atlas instead of sending a file. Never paste employee data into a chat or an outside tool.'],
      ['When something goes wrong', 'Tell the security team straight away, even if you only suspect a leak. Reporting early is never held against you.']]],
    ['Giving useful feedback', 'A short course for anyone who reviews work.', 'communication', false, [
      ['Start with what you saw', 'Describe the work, not the person. Say what happened and what effect it had.'],
      ['Agree on the next step', 'End with one thing to change and when you will look at it together.']]],
  ]) {
    const course = (await one(`INSERT INTO public.lms_courses (organisation_id, title, description, category, competency_code, duration_mins, visibility, status, is_mandatory_onboarding, created_by) VALUES ($1::uuid, $2, $3, 'Company', $4, $5, 'organisation', 'published', $6, $7::uuid) RETURNING id`, [ORG, title, description, code, lessons.length * 10, mandatory, toUuid('u-hr-02')])).id;
    for (const [i, [name, body]] of lessons.entries()) await db.query(`INSERT INTO public.lms_lessons (organisation_id, course_id, title, content_type, content_body, duration_mins, position) VALUES ($1::uuid, $2::uuid, $3, 'text', $4, 10, $5)`, [ORG, course, name, body, i + 1]);
  }

  // 4. Things people asked for, entered as those people.
  for (const [who, code, subject, description, priority] of [
    ['u-des-04', 'salary_certificate', 'Salary certificate for a home loan', 'The bank needs the last three months on letterhead.', 'high'],
    ['u-int-05', 'employment_letter', 'Internship letter for my college', 'Please include the start date and my mentor’s name.', 'normal'],
    ['u-eng-08', 'asset_allocation', 'Second monitor for the Chennai desk', 'A 27 inch monitor would help while debugging.', 'low'],
  ]) {
    await actAs(who);
    await db.query(`INSERT INTO public.hr_requests (organisation_id, ticket_code, requester_id, category_id, subject, description, priority) VALUES ($1::uuid, '', $2::uuid, $3::uuid, $4, $5, $6)`, [ORG, toUuid(who), (await category('hr_request_categories', code)).id, subject, description, priority]);
  }
  for (const l of pendingLeave) {
    await actAs(l.user_id);
    await db.query(`INSERT INTO public.leave_requests (organisation_id, user_id, leave_type, leave_type_code, start_date, end_date, total_days, reason) VALUES ($1::uuid, $2::uuid, $3::text::leave_type, $3::text, $4, $5, $6, $7)`, [ORG, toUuid(l.user_id), l.leave_type, l.start_date, l.end_date, l.total_days, l.reason]);
  }
  const claim = async (who, title, code, amount, daysAgo) => {
    await actAs(who);
    const c = await category('expense_categories', code);
    return (await one(`INSERT INTO public.expense_claims (organisation_id, user_id, title, category, category_id, amount, expense_date, submitted_at) VALUES ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7::date, $7::date) RETURNING id`, [ORG, toUuid(who), title, c.name, c.id, amount, inDays(-daysAgo)])).id;
  };
  const passId = await claim('u-eng-03', 'GopherCon India 2026 pass', 'learning', 12500, 9);
  const netId = await claim('u-admin-01', 'Broadband for December', 'equipment', 1499, 5);
  // Each approver says yes in turn: the manager, then finance.
  for (const id of [passId, netId]) {
    await actAs(null);
    const steps = (await db.query(`SELECT s.instance_id, s.assigned_approver_id AS who FROM public.workflow_step_actions s JOIN public.expense_claims c ON c.workflow_instance_id = s.instance_id WHERE c.id = $1::uuid ORDER BY s.step_order`, [id])).rows;
    for (const s of steps) {
      await actAs(s.who);
      await db.query(`SELECT public.decide_workflow_step($1::uuid, 'approved', NULL)`, [s.instance_id]);
    }
  }
  for (const c of pendingClaims) await claim(...c);
  await actAs('u-eng-12');
  await db.query(`INSERT INTO public.attendance_regularisations (organisation_id, user_id, work_date, requested_clock_in, requested_clock_out, requested_work_mode, reason) VALUES ($1::uuid, $2::uuid, $3, '09:40', '18:45', 'remote', 'Forgot to clock out before the train')`, [ORG, toUuid('u-eng-12'), workdayBack(3)]);
  await actAs('u-eng-08');
  await db.query(`INSERT INTO public.overtime_requests (organisation_id, user_id, work_date, requested_minutes, reason) VALUES ($1::uuid, $2::uuid, $3, 120, 'Bank file export fix before the payroll lock')`, [ORG, toUuid('u-eng-08'), workdayBack(2)]);

  // 5. Real payroll runs for the last three months (paid) and this month (waiting for approval).
  const now = new Date();
  for (let back = 3; back >= 0; back--) {
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const last = new Date(now.getFullYear(), now.getMonth() - back + 1, 0);
    await actAs('u-fin-10');
    const run = (await one(`SELECT public.calculate_payroll_run($1, $2::date, $3::date, $3::date, $4::uuid) AS id`, [first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), localDate(first), localDate(last), entity])).id;
    if (back > 0) await db.query(`UPDATE public.payroll_runs SET status = 'disbursed', approved_by = 'Rohan Agarwal' WHERE id = $1::uuid`, [run]);
  }
  await actAs(null);
  await db.exec('COMMIT');
}
