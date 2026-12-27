/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Seed dataset for the local dev backend — "Atlas Technologies Pvt. Ltd.",
 * a 12-person product company headquartered in Bengaluru with teammates
 * across Mumbai, Pune, Chennai, Hyderabad, Delhi NCR and Kolkata.
 * Money is INR; payroll follows Indian structure (Basic+HRA, special
 * allowance, EPF 12%, Professional Tax, TDS). All people and partner
 * companies are fictional.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const nowIso = () => new Date().toISOString();
export const dayOffsetIso = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
/** Local (not UTC) calendar date — matches getLocalDateString() used across the app. */
export const dayOffsetDate = (days: number) => localDate(new Date(Date.now() + days * 86400_000));
/** Local date of the n-th previous working day (Mon–Fri), n ≥ 1. */
const workday = (n: number) => {
  const d = new Date();
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return localDate(d);
};
/** ISO timestamp for a local wall-clock time `days` from today, e.g. at(0, 11, 0) = today 11:00 local. */
const at = (days: number, h: number, m = 0) => {
  const d = new Date(Date.now() + days * 86400_000);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const DEPT = {
  exec: 'd1111111-1111-1111-1111-111111111111',
  product: 'd2222222-2222-2222-2222-222222222222',
  eng: 'd3333333-3333-3333-3333-333333333333',
  people: 'd4444444-4444-4444-4444-444444444444',
  finance: 'd5555555-5555-5555-5555-555555555555',
};
const TEAM = {
  platform: 't1111111-1111-1111-1111-111111111111',
  security: 't2222222-2222-2222-2222-222222222222',
  design: 't3333333-3333-3333-3333-333333333333',
  talent: 't4444444-4444-4444-4444-444444444444',
  growth: 't5555555-5555-5555-5555-555555555555',
};

const prefs = {
  email_alerts: true,
  task_assigned: true,
  mention_alerts: true,
  daily_digest: false,
  desktop_push: true,
};

const person = (p: any) => ({
  account_status: 'active',
  lifecycle_status: 'active',
  avatar_url: null,
  timezone: 'Asia/Kolkata',
  notification_preferences: prefs,
  updated_at: nowIso(),
  ...p,
});

export const SEED_PROFILES: any[] = [
  person({
    id: 'u-admin-01', email: 'admin@atlas.dev', name: 'Harsh Tripathi', role: 'super_admin',
    title: 'Co-founder & CTO', phone: '+91 98450 21734', work_hours: '09:30 – 18:30 IST', joined_date: '2023-04-03',
    department_id: DEPT.exec, team_id: TEAM.platform, location: 'Bengaluru, Karnataka',
    status: 'available', status_text: 'Shipping payroll v3', manager_id: 'u-ceo-06',
    bio: 'Builds the platform and the team behind it. IIT Kanpur alum, ex-Flipkart. Will talk about Postgres for hours.',
    skills: ['TypeScript', 'PostgreSQL', 'System Design', 'Hiring'], created_at: dayOffsetIso(-620),
  }),
  person({
    id: 'u-ceo-06', email: 'vikram.rao@atlas.dev', name: 'Vikram Rao', role: 'ceo',
    title: 'Co-founder & CEO', phone: '+91 98860 44120', work_hours: '09:00 – 19:00 IST', joined_date: '2023-04-03',
    department_id: DEPT.exec, team_id: TEAM.platform, location: 'Bengaluru, Karnataka',
    status: 'focus', status_text: 'Board prep · Series A', manager_id: null,
    bio: 'Second-time founder. Obsessed with making HR feel human for Indian SMBs.',
    skills: ['Strategy', 'Fundraising', 'Sales', 'Leadership'], created_at: dayOffsetIso(-620),
  }),
  person({
    id: 'u-hr-02', email: 'meera.iyer@atlas.dev', name: 'Meera Iyer', role: 'hr',
    title: 'Head of People', phone: '+91 98410 63318', work_hours: '09:30 – 18:00 IST', joined_date: '2023-08-14',
    department_id: DEPT.people, team_id: TEAM.talent, location: 'Chennai, Tamil Nadu',
    status: 'available', status_text: 'Investment proofs window open', manager_id: 'u-ceo-06',
    bio: 'People ops, POSH committee chair and the reason our leave policy makes sense.',
    skills: ['HR Operations', 'Payroll Compliance', 'POSH', 'Talent'], created_at: dayOffsetIso(-480),
  }),
  person({
    id: 'u-mgr-07', email: 'priya.nair@atlas.dev', name: 'Priya Nair', role: 'manager',
    title: 'Director of Engineering', phone: '+91 98201 77412', work_hours: '10:00 – 19:00 IST', joined_date: '2023-11-06',
    department_id: DEPT.eng, team_id: TEAM.platform, location: 'Bengaluru, Karnataka',
    status: 'meeting', status_text: 'Sprint planning', manager_id: 'u-admin-01',
    bio: 'From Kochi, lives in Indiranagar. Runs platform and security engineering.',
    skills: ['Engineering Management', 'Architecture', 'OKRs', 'Go'], created_at: dayOffsetIso(-400),
  }),
  person({
    id: 'u-eng-03', email: 'arjun.mehta@atlas.dev', name: 'Arjun Mehta', role: 'team_lead',
    title: 'Security & Infra Lead', phone: '+91 98112 34098', work_hours: '10:30 – 19:30 IST', joined_date: '2024-01-15',
    department_id: DEPT.eng, team_id: TEAM.security, location: 'Mumbai, Maharashtra',
    status: 'available', status_text: 'DPDP audit prep', manager_id: 'u-mgr-07',
    bio: 'Keeps the lights on and the data safe. Weekend trekker in the Sahyadris.',
    skills: ['AWS Mumbai region', 'PostgreSQL', 'Security', 'Terraform'], created_at: dayOffsetIso(-340),
  }),
  person({
    id: 'u-des-04', email: 'ananya.deshpande@atlas.dev', name: 'Ananya Deshpande', role: 'employee',
    title: 'Principal Product Designer', phone: '+91 98220 51907', work_hours: '10:00 – 18:30 IST', joined_date: '2024-03-04',
    department_id: DEPT.product, team_id: TEAM.design, location: 'Pune, Maharashtra',
    status: 'focus', status_text: 'Design system v3', manager_id: 'u-mgr-07',
    bio: 'NID Ahmedabad. Designs calm, dense interfaces and paints on weekends.',
    skills: ['Design Systems', 'Figma', 'Prototyping', 'Accessibility'], created_at: dayOffsetIso(-290),
  }),
  person({
    id: 'u-int-05', email: 'dev.kapoor@atlas.dev', name: 'Dev Kapoor', role: 'intern', lifecycle_status: 'onboarding',
    title: 'Software Engineering Intern', phone: '+91 99100 54321', work_hours: '10:00 – 18:00 IST', joined_date: dayOffsetDate(-18),
    department_id: DEPT.eng, team_id: TEAM.security, location: 'Gurugram, Haryana',
    status: 'available', status_text: 'Onboarding sprint', manager_id: 'u-eng-03',
    bio: 'Final-year B.Tech at DTU. Writing Playwright tests and learning everything.',
    skills: ['TypeScript', 'React', 'Playwright'], created_at: dayOffsetIso(-18),
  }),
  person({
    id: 'u-eng-08', email: 'karthik.s@atlas.dev', name: 'Karthik Subramanian', role: 'employee',
    title: 'Senior Backend Engineer', phone: '+91 94440 18275', work_hours: '10:00 – 19:00 IST', joined_date: '2024-06-10',
    department_id: DEPT.eng, team_id: TEAM.platform, location: 'Chennai, Tamil Nadu',
    status: 'available', status_text: 'TDS engine refactor', manager_id: 'u-mgr-07',
    bio: 'Payroll engine owner. Knows every clause of the Income Tax Act that touches salary.',
    skills: ['Go', 'PostgreSQL', 'Kafka', 'Payroll'], created_at: dayOffsetIso(-220),
  }),
  person({
    id: 'u-ta-09', email: 'fatima.sheikh@atlas.dev', name: 'Fatima Sheikh', role: 'employee',
    title: 'Talent Acquisition Partner', phone: '+91 98490 72266', work_hours: '09:30 – 18:30 IST', joined_date: '2024-09-02',
    department_id: DEPT.people, team_id: TEAM.talent, location: 'Hyderabad, Telangana',
    status: 'meeting', status_text: 'Final rounds today', manager_id: 'u-hr-02',
    bio: 'Hires engineers who stay. Biryani reviewer, unofficially.',
    skills: ['Recruiting', 'Employer Branding', 'Sourcing'], created_at: dayOffsetIso(-160),
  }),
  person({
    id: 'u-fin-10', email: 'rohan.agarwal@atlas.dev', name: 'Rohan Agarwal', role: 'employee',
    title: 'Finance & Compliance Manager', phone: '+91 98300 45512', work_hours: '09:30 – 18:30 IST', joined_date: '2024-02-19',
    department_id: DEPT.finance, team_id: TEAM.growth, location: 'Kolkata, West Bengal',
    status: 'away', status_text: 'GST filing day', manager_id: 'u-ceo-06',
    bio: 'Chartered Accountant. Runs payroll disbursal, GST and statutory filings.',
    skills: ['Payroll', 'GST', 'Statutory Compliance', 'Tally'], created_at: dayOffsetIso(-300),
  }),
  person({
    id: 'u-gtm-11', email: 'simran.kaur@atlas.dev', name: 'Simran Kaur', role: 'manager',
    title: 'Head of Partnerships', phone: '+91 98140 33021', work_hours: '10:00 – 19:00 IST', joined_date: '2024-05-13',
    department_id: DEPT.finance, team_id: TEAM.growth, location: 'Gurugram, Haryana',
    status: 'available', status_text: 'Partner QBRs this week', manager_id: 'u-ceo-06',
    bio: 'Builds channel partnerships with CA firms and co-working networks across India.',
    skills: ['Partnerships', 'Enterprise Sales', 'Negotiation'], created_at: dayOffsetIso(-240),
  }),
  person({
    id: 'u-eng-12', email: 'aditya.joshi@atlas.dev', name: 'Aditya Joshi', role: 'employee', status: 'leave',
    title: 'Frontend Engineer', phone: '+91 97300 88114', work_hours: '10:00 – 19:00 IST', joined_date: '2025-01-06',
    department_id: DEPT.eng, team_id: TEAM.platform, location: 'Pune, Maharashtra',
    status_text: 'On leave', manager_id: 'u-mgr-07',
    bio: 'React, animations and chai — in that order.',
    skills: ['React', 'TypeScript', 'CSS', 'Motion'], created_at: dayOffsetIso(-200),
  }),
];

/* ---------------- Payroll helpers (monthly, INR) ---------------- */
const slip = (id: string, user_id: string, period: string, pay_date: string, base: number, allowances: number, bonus: number, status: 'paid' | 'scheduled', bank: string) => {
  const basic = Math.round(base * 0.57); // Basic share inside Basic+HRA
  const epf = Math.round(basic * 0.12);
  const pt = 200; // Professional Tax (Karnataka slab)
  const gross = base + allowances + bonus;
  const tds = Math.round(gross * (gross > 300000 ? 0.24 : gross > 150000 ? 0.16 : 0.08));
  return {
    id, user_id, period, pay_date, payroll_run_id: `pr-${id.split('-')[1]}`,
    base_salary: base, allowances, bonus,
    tax_deduction: tds, benefits_deduction: epf + pt,
    net_pay: gross - tds - epf - pt,
    currency: 'INR', status, bank_last4: bank,
  };
};

/** The exact lines behind each demo payslip, as a payroll run would have saved them. */
const runItem = (s: any) => {
  const basic = Math.round(s.base_salary * 0.57);
  const epf = s.benefits_deduction - 200;
  return {
    id: `pri-${s.id}`, payroll_run_id: s.payroll_run_id, user_id: s.user_id,
    basic, hra: s.base_salary - basic, allowances: s.allowances, overtime_pay: 0, bonus: s.bonus, arrears: 0, reimbursements: 0,
    lop_days: 0, lop_deduction: 0, gross_earnings: s.base_salary + s.allowances + s.bonus,
    epf_employee: epf, epf_employer: epf, esi_employee: 0, esi_employer: 0, pt_deduction: 200,
    tds_deduction: s.tax_deduction, other_deductions: 0, net_pay: s.net_pay,
  };
};

/** Demo data plus the records the database would derive from it. */
export function buildSeedDb(): Record<string, any[]> {
  const db = baseSeed();
  const staff = db.profiles.filter((p) => p.role !== 'guest' && p.account_status === 'active');
  db.employees = staff.map((p, i) => ({
    id: `emp-${p.id}`, profile_id: p.id, employee_code: `EMP-${String(i + 1).padStart(4, '0')}`, joining_date: p.joined_date ?? null,
    lifecycle_status: p.lifecycle_status ?? 'active', fnf_handed_off: false, probation_months: 6, notice_period_days: 30, employment_type: 'full_time',
  }));
  db.payroll_run_items = db.payslips.map(runItem);
  db.employee_salary_assignments = db.payslips.filter((s) => s.payroll_run_id === 'pr-dec26').map((s) => {
    const i = runItem(s);
    return {
      id: `sal-${s.user_id}`, employee_id: `emp-${s.user_id}`, annual_ctc: i.gross_earnings * 12, monthly_basic: i.basic, monthly_hra: i.hra,
      monthly_allowances: i.allowances, monthly_fixed_deductions: 0, effective_from: '2026-04-01', created_at: '2026-04-01T00:00:00Z',
    };
  });
  return db;
}

function baseSeed(): Record<string, any[]> {
  return {
    profiles: [...SEED_PROFILES],
    departments: [
      { id: DEPT.exec, name: 'Leadership', description: 'Company strategy, fundraising and governance', lead_id: 'u-ceo-06', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: DEPT.product, name: 'Product & Design', description: 'Product strategy, research and design systems', lead_id: 'u-des-04', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: DEPT.eng, name: 'Engineering', description: 'Platform, payroll engine, infra and security', lead_id: 'u-mgr-07', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: DEPT.people, name: 'People Operations', description: 'Hiring, lifecycle, payroll compliance and culture', lead_id: 'u-hr-02', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: DEPT.finance, name: 'Finance & Growth', description: 'Finance, statutory filings and partnerships', lead_id: 'u-fin-10', created_at: dayOffsetIso(-500), updated_at: nowIso() },
    ],
    teams: [
      { id: TEAM.platform, department_id: DEPT.eng, name: 'Platform & Payroll Engine', lead_id: 'u-mgr-07', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: TEAM.security, department_id: DEPT.eng, name: 'Security & Infra', lead_id: 'u-eng-03', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: TEAM.design, department_id: DEPT.product, name: 'Design Studio', lead_id: 'u-des-04', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: TEAM.talent, department_id: DEPT.people, name: 'Talent & Culture', lead_id: 'u-hr-02', created_at: dayOffsetIso(-600), updated_at: nowIso() },
      { id: TEAM.growth, department_id: DEPT.finance, name: 'Finance & Partnerships', lead_id: 'u-gtm-11', created_at: dayOffsetIso(-500), updated_at: nowIso() },
    ],
    projects: [
      { id: 'p-atlas-core', name: 'Payroll Engine v3', category: 'engineering', description: 'New Regime TDS calculator, EPF/ESI automation and bank file exports (NEFT/RTGS).', status: 'on_track', progress: 78, owner_id: 'u-admin-01', deadline: dayOffsetDate(21), created_at: dayOffsetIso(-45), updated_at: nowIso() },
      { id: 'p-hrms-suite', name: 'FY 26–27 Appraisal Cycle', category: 'operations', description: 'Goal setting, 360° feedback, calibration and increment letters for the April cycle.', status: 'on_track', progress: 62, owner_id: 'u-hr-02', deadline: dayOffsetDate(14), created_at: dayOffsetIso(-35), updated_at: nowIso() },
      { id: 'p-soc2-audit', name: 'DPDP Act Readiness', category: 'security', description: 'Consent logging, data-retention rules and breach runbooks for the Digital Personal Data Protection Act.', status: 'at_risk', progress: 54, owner_id: 'u-eng-03', deadline: dayOffsetDate(30), created_at: dayOffsetIso(-25), updated_at: nowIso() },
    ],
    project_members: [
      { id: 'pm-1', project_id: 'p-atlas-core', user_id: 'u-admin-01', role: 'Lead', created_at: dayOffsetIso(-45) },
      { id: 'pm-2', project_id: 'p-atlas-core', user_id: 'u-eng-08', role: 'Engine owner', created_at: dayOffsetIso(-44) },
      { id: 'pm-3', project_id: 'p-atlas-core', user_id: 'u-des-04', role: 'Design', created_at: dayOffsetIso(-40) },
      { id: 'pm-4', project_id: 'p-hrms-suite', user_id: 'u-hr-02', role: 'Lead', created_at: dayOffsetIso(-35) },
      { id: 'pm-5', project_id: 'p-hrms-suite', user_id: 'u-admin-01', role: 'Sponsor', created_at: dayOffsetIso(-35) },
      { id: 'pm-6', project_id: 'p-hrms-suite', user_id: 'u-int-05', role: 'Contributor', created_at: dayOffsetIso(-15) },
      { id: 'pm-7', project_id: 'p-soc2-audit', user_id: 'u-eng-03', role: 'Lead', created_at: dayOffsetIso(-25) },
      { id: 'pm-8', project_id: 'p-soc2-audit', user_id: 'u-mgr-07', role: 'Reviewer', created_at: dayOffsetIso(-24) },
      { id: 'pm-9', project_id: 'p-atlas-core', user_id: 'u-eng-12', role: 'Frontend', created_at: dayOffsetIso(-30) },
      { id: 'pm-10', project_id: 'p-atlas-core', user_id: 'u-fin-10', role: 'Compliance', created_at: dayOffsetIso(-30) },
    ],
    project_milestones: [
      { id: 'm-1', project_id: 'p-atlas-core', title: 'New Regime TDS slabs (Budget 2026)', date: dayOffsetDate(-5), status: 'done', created_at: dayOffsetIso(-30) },
      { id: 'm-2', project_id: 'p-atlas-core', title: 'HDFC / ICICI bank file export', date: dayOffsetDate(7), status: 'active', created_at: dayOffsetIso(-20) },
      { id: 'm-3', project_id: 'p-hrms-suite', title: 'Manager calibration week', date: dayOffsetDate(10), status: 'active', created_at: dayOffsetIso(-15) },
      { id: 'm-4', project_id: 'p-soc2-audit', title: 'Consent manager go-live', date: dayOffsetDate(18), status: 'upcoming', created_at: dayOffsetIso(-10) },
    ],
    tasks: [
      { id: 'task-1', title: 'Publish revised leave policy (EL / SL / CL)', description: 'Align earned-leave accrual and carry-forward with the Karnataka Shops & Establishments Act.', status: 'in_progress', priority: 'high', project_id: 'p-hrms-suite', assignee_id: 'u-hr-02', creator_id: 'u-admin-01', due_date: dayOffsetDate(2), tags: ['Policy', 'Compliance'], created_at: dayOffsetIso(-5), updated_at: nowIso() },
      { id: 'task-2', title: 'Verify EPF ECR file for December', description: 'Cross-check UAN-wise contributions before upload to the EPFO portal.', status: 'todo', priority: 'urgent', project_id: 'p-atlas-core', assignee_id: 'u-admin-01', creator_id: 'u-fin-10', due_date: dayOffsetDate(0), tags: ['Payroll', 'EPF'], created_at: dayOffsetIso(-4), updated_at: nowIso() },
      { id: 'task-3', title: 'Design payslip v3 with tax-regime toggle', description: 'Show Old vs New regime comparison and YTD TDS on the payslip.', status: 'review', priority: 'medium', project_id: 'p-atlas-core', assignee_id: 'u-des-04', creator_id: 'u-admin-01', due_date: dayOffsetDate(5), tags: ['Design', 'Payslip'], created_at: dayOffsetIso(-7), updated_at: nowIso() },
      { id: 'task-4', title: 'Complete intern onboarding checklist', description: 'Laptop, GitHub access, buddy intro and first PR merged.', status: 'completed', priority: 'low', project_id: 'p-hrms-suite', assignee_id: 'u-int-05', creator_id: 'u-hr-02', due_date: dayOffsetDate(-1), tags: ['Onboarding'], created_at: dayOffsetIso(-10), updated_at: nowIso() },
      { id: 'task-5', title: 'Approve December payroll run', description: 'Reconcile LOP days, joiner proration and Diwali bonus arrears before disbursal.', status: 'in_progress', priority: 'urgent', project_id: 'p-hrms-suite', assignee_id: 'u-admin-01', creator_id: 'u-hr-02', due_date: dayOffsetDate(1), tags: ['Payroll', 'Finance'], created_at: dayOffsetIso(-2), updated_at: nowIso() },
      { id: 'task-6', title: 'Map personal-data fields for DPDP consent', description: 'Inventory every PII column and its lawful purpose.', status: 'blocked', priority: 'high', project_id: 'p-soc2-audit', assignee_id: 'u-eng-03', creator_id: 'u-mgr-07', due_date: dayOffsetDate(-1), tags: ['Security', 'DPDP'], created_at: dayOffsetIso(-6), updated_at: nowIso() },
      { id: 'task-7', title: 'Form 16 Part B generation', description: 'Generate Form 16 for FY 2025–26 leavers and email via secure link.', status: 'todo', priority: 'medium', project_id: 'p-atlas-core', assignee_id: 'u-eng-08', creator_id: 'u-fin-10', due_date: dayOffsetDate(6), tags: ['Tax'], created_at: dayOffsetIso(-3), updated_at: nowIso() },
      { id: 'task-8', title: 'Shortlist for Senior Backend Engineer', description: 'Screen 18 applicants; schedule 4 tech rounds with Priya.', status: 'in_progress', priority: 'high', project_id: 'p-hrms-suite', assignee_id: 'u-ta-09', creator_id: 'u-hr-02', due_date: dayOffsetDate(3), tags: ['Hiring'], created_at: dayOffsetIso(-4), updated_at: nowIso() },
    ],
    task_checklists: [
      { id: 'sub-1', task_id: 'task-2', text: 'Match UAN list with active employees', completed: true, position: 0, assignee_id: 'u-admin-01', created_at: dayOffsetIso(-3) },
      { id: 'sub-2', task_id: 'task-2', text: 'Validate EPS / EPF split for wages above ₹15,000', completed: false, position: 1, assignee_id: 'u-fin-10', created_at: dayOffsetIso(-2) },
      { id: 'sub-3', task_id: 'task-5', text: 'Confirm LOP days from attendance', completed: true, position: 0, assignee_id: 'u-hr-02', created_at: dayOffsetIso(-1) },
    ],
    task_comments: [
      { id: 'tc-1', task_id: 'task-1', author_id: 'u-hr-02', content: 'Draft is ready — carry-forward capped at 30 EL, encashment on exit.', created_at: dayOffsetIso(-1) },
      { id: 'tc-2', task_id: 'task-2', author_id: 'u-fin-10', content: 'Two UANs are missing KYC; flagged them to the employees.', created_at: dayOffsetIso(-1) },
    ],
    task_dependencies: [{ id: 'td-1', task_id: 'task-6', depends_on_task_id: 'task-2', created_at: dayOffsetIso(-3) }],
    meetings: [
      {
        id: 'meet-1', title: 'Payroll Engine v3 · weekly sync', project_id: 'p-atlas-core',
        date: dayOffsetDate(0), time: '11:00 AM IST', duration: '45 mins', duration_minutes: 45, starts_at: at(0, 11),
        status: 'upcoming', lead_id: 'u-admin-01', meeting_link: 'https://meet.google.com/atl-payr-v3',
        agenda: ['Bank file export status (HDFC, ICICI)', 'New Regime TDS edge cases', 'Form 16 timeline'],
        summary: 'Weekly engineering + finance alignment on payroll.', integration_status: 'synced', created_at: dayOffsetIso(-2), updated_at: nowIso(),
      },
      {
        id: 'meet-2', title: 'People Ops & hiring stand-up', project_id: 'p-hrms-suite',
        date: dayOffsetDate(1), time: '04:00 PM IST', duration: '30 mins', duration_minutes: 30, starts_at: at(1, 16),
        status: 'upcoming', lead_id: 'u-hr-02', meeting_link: 'https://meet.google.com/atl-ppl-ops',
        agenda: ['Pending leave approvals before Christmas', 'Senior Backend offer — CTC band', 'Appraisal calendar'],
        summary: 'Weekly people operations cadence.', integration_status: 'synced', created_at: dayOffsetIso(-3), updated_at: nowIso(),
      },
      {
        id: 'meet-3', title: 'Q3 business review with board', project_id: 'p-soc2-audit',
        date: dayOffsetDate(3), time: '06:30 PM IST', duration: '60 mins', duration_minutes: 60, starts_at: at(3, 18, 30),
        status: 'upcoming', lead_id: 'u-ceo-06', meeting_link: 'https://meet.google.com/atl-board-q3',
        agenda: ['ARR and burn', 'Headcount plan FY 26–27', 'DPDP readiness'],
        summary: 'Leadership review of Q3 (Oct–Dec) metrics.', integration_status: 'none', created_at: dayOffsetIso(-4), updated_at: nowIso(),
      },
    ],
    meeting_participants: [
      { id: 'mp-1', meeting_id: 'meet-1', user_id: 'u-admin-01' },
      { id: 'mp-2', meeting_id: 'meet-1', user_id: 'u-eng-08' },
      { id: 'mp-3', meeting_id: 'meet-1', user_id: 'u-fin-10' },
      { id: 'mp-4', meeting_id: 'meet-2', user_id: 'u-hr-02' },
      { id: 'mp-5', meeting_id: 'meet-2', user_id: 'u-admin-01' },
      { id: 'mp-6', meeting_id: 'meet-3', user_id: 'u-ceo-06' },
      { id: 'mp-7', meeting_id: 'meet-3', user_id: 'u-admin-01' },
      { id: 'mp-8', meeting_id: 'meet-2', user_id: 'u-ta-09' },
    ],
    decisions: [
      { id: 'dec-1', code: 'DEC-101', title: 'Default all new joiners to the New Tax Regime', context: 'Budget 2026 made the New Regime default; most employees under ₹15 L benefit.', impact: 'Payroll computes New Regime unless the employee opts out during the April declaration window.', status: 'formalized', project_id: 'p-atlas-core', meeting_id: 'meet-1', author_id: 'u-admin-01', formalized_at: dayOffsetIso(-10), created_at: dayOffsetIso(-12), updated_at: nowIso() },
      { id: 'dec-2', code: 'DEC-102', title: '14-day notice for leave longer than 5 working days', context: 'Long leave around Diwali and year-end left projects uncovered.', impact: 'EL requests over 5 working days need 14 days notice and a named backup.', status: 'review', project_id: 'p-hrms-suite', meeting_id: 'meet-2', author_id: 'u-hr-02', created_at: dayOffsetIso(-4), updated_at: nowIso() },
    ],
    project_doubts: [
      { id: 'dbt-1', project_id: 'p-hrms-suite', task_id: 'task-1', asked_by: 'u-int-05', question: 'Does sick leave need the 14-day notice too?', answer: 'No — SL and emergency leave are exempt. A medical certificate is needed only beyond 2 days.', answered_by: 'u-hr-02', answered_at: dayOffsetIso(-1), status: 'answered', created_at: dayOffsetIso(-2), updated_at: nowIso() },
    ],
    calendar_events: [
      { id: 'ce-1', title: 'Investment proof submission closes', description: 'Upload 80C / 80D / HRA proofs for final TDS computation.', event_type: 'company', start_date: dayOffsetDate(2), end_date: dayOffsetDate(2), owner_id: 'u-hr-02', project_id: 'p-hrms-suite', created_at: dayOffsetIso(-5), updated_at: nowIso() },
      { id: 'ce-2', title: 'Payroll lock · December', description: 'No attendance changes after this date.', event_type: 'deadline', start_date: dayOffsetDate(4), end_date: dayOffsetDate(4), owner_id: 'u-fin-10', project_id: null, created_at: dayOffsetIso(-3), updated_at: nowIso() },
    ],
    holidays: [
      { id: 'hol-1', name: 'Christmas', holiday_date: '2026-12-25', region: 'India', created_at: dayOffsetIso(-60) },
      { id: 'hol-2', name: 'Makar Sankranti / Pongal', holiday_date: '2027-01-14', region: 'India', created_at: dayOffsetIso(-60) },
      { id: 'hol-3', name: 'Republic Day', holiday_date: '2027-01-26', region: 'India', created_at: dayOffsetIso(-60) },
      { id: 'hol-4', name: 'Holi', holiday_date: '2027-03-22', region: 'India', created_at: dayOffsetIso(-30) },
    ],
    channels: [
      { id: 'ch-general', name: 'general', description: 'Company-wide updates', is_private: false, created_by: 'u-admin-01', created_at: dayOffsetIso(-500) },
      { id: 'ch-eng', name: 'engineering', description: 'Deploys, incidents and architecture', is_private: false, created_by: 'u-eng-03', created_at: dayOffsetIso(-480) },
      { id: 'ch-hr', name: 'people-ops', description: 'Leave, payroll, policies and culture', is_private: false, created_by: 'u-hr-02', created_at: dayOffsetIso(-450) },
    ],
    messages: [
      { id: 'msg-1', channel_id: 'ch-general', author_id: 'u-ceo-06', content: 'Diwali bonus has been credited with November salary. Thank you all for a record quarter 🪔', created_at: dayOffsetIso(-3) },
      { id: 'msg-2', channel_id: 'ch-general', author_id: 'u-hr-02', content: 'Reminder: investment proofs (80C, 80D, rent receipts) are due by Friday. Missing proofs = higher TDS in Jan–Mar.', created_at: dayOffsetIso(-1) },
      { id: 'msg-3', channel_id: 'ch-eng', author_id: 'u-eng-03', content: 'Mumbai region failover drill passed. RTO 4 min.', created_at: nowIso() },
    ],
    announcements: [
      { id: 'ann-1', title: '2027 holiday calendar is live', content: '10 gazetted holidays plus 2 restricted holidays of your choice. Check Calendar → Holidays and plan your long weekends early.', author_id: 'u-hr-02', category: 'People Ops', pinned: true, created_at: dayOffsetIso(-3) },
      { id: 'ann-2', title: 'Investment declaration window closes Friday', content: 'Upload proofs for 80C, 80D, HRA and home-loan interest. Unverified declarations will be reversed in January payroll.', author_id: 'u-fin-10', category: 'Payroll', pinned: false, created_at: dayOffsetIso(-1) },
      { id: 'ann-3', title: 'Offsite: Coorg, 22–24 January', content: 'All-hands offsite at Coorg. Travel from Bengaluru by bus; outstation folks fly into BLR on the 21st. RSVP in #general.', author_id: 'u-ceo-06', category: 'Culture', pinned: false, created_at: dayOffsetIso(-6) },
    ],
    knowledge_categories: [
      { id: 'c1111111-1111-1111-1111-111111111111', name: 'Engineering', slug: 'engineering', description: 'Specs, runbooks and architecture', created_at: dayOffsetIso(-400) },
      { id: 'c2222222-2222-2222-2222-222222222222', name: 'Security & Compliance', slug: 'security', description: 'DPDP, ISO 27001 and access policies', created_at: dayOffsetIso(-400) },
      { id: 'c4444444-4444-4444-4444-444444444444', name: 'People Policies', slug: 'operations', description: 'Leave, payroll, POSH and benefits', created_at: dayOffsetIso(-400) },
    ],
    knowledge_documents: [
      {
        id: 'doc-1', code: 'POL-104', title: 'Leave Policy — EL, SL, CL & Holidays',
        content: '# POL-104: Leave Policy\n\n## Entitlement\nEarned Leave (EL): 18 days/year, accrued monthly. Sick Leave (SL): 10 days. Casual Leave (CL): 8 days. Plus 10 gazetted and 2 restricted holidays.\n\n## Carry forward\nEL carries forward up to 30 days and is encashed at exit. SL and CL lapse on 31 March.\n\n## Approvals\nManagers respond within 24 working hours. Leave over 5 working days needs 14 days notice.',
        table_of_contents: ['Entitlement', 'Carry forward', 'Approvals'],
        category_id: 'c4444444-4444-4444-4444-444444444444', project_id: 'p-hrms-suite', status: 'approved', author_id: 'u-hr-02', version: '3.1', created_at: dayOffsetIso(-20), updated_at: dayOffsetIso(-2),
      },
      {
        id: 'doc-2', code: 'SEC-012', title: 'DPDP Act — personal data handling',
        content: '# SEC-012: Personal Data Handling\n\n## Lawful purpose\nEvery personal-data field must map to a documented purpose and retention period.\n\n## Breach response\nNotify the Data Protection Board and affected employees within 72 hours of confirmation.',
        table_of_contents: ['Lawful purpose', 'Breach response'],
        category_id: 'c2222222-2222-2222-2222-222222222222', project_id: 'p-soc2-audit', status: 'approved', author_id: 'u-eng-03', version: '1.4', created_at: dayOffsetIso(-15), updated_at: dayOffsetIso(-1),
      },
      {
        id: 'doc-3', code: 'PAY-2026', title: 'Salary structure, reimbursements & learning budget',
        content: '# Salary structure FY 2026–27\n\n## Components\nBasic is 40% of CTC; HRA is 50% of Basic (metro). Special allowance balances the rest. EPF at 12% of Basic.\n\n## Reimbursements\nInternet ₹1,500/month, mobile ₹1,000/month, books and courses up to ₹50,000/year.',
        table_of_contents: ['Components', 'Reimbursements'],
        category_id: 'c4444444-4444-4444-4444-444444444444', project_id: 'p-hrms-suite', status: 'review', author_id: 'u-fin-10', version: '1.0', created_at: dayOffsetIso(-6), updated_at: nowIso(),
      },
    ],
    knowledge_document_versions: [],
    files: [
      { id: 'f-1', name: 'Org_Chart_Dec_2026.pdf', storage_path: 'uploads/u-hr-02/Org_Chart_Dec_2026.pdf', size_bytes: 493568, file_type: 'application/pdf', owner_id: 'u-hr-02', project_id: 'p-hrms-suite', folder: 'HR & People', permissions: 'Internal', created_at: dayOffsetIso(-6), updated_at: dayOffsetIso(-6) },
      { id: 'f-2', name: 'Payroll_Engine_v3_Architecture.png', storage_path: 'uploads/u-eng-08/Payroll_Engine_v3_Architecture.png', size_bytes: 1269760, file_type: 'image/png', owner_id: 'u-eng-08', project_id: 'p-atlas-core', folder: 'Engineering', permissions: 'Internal', created_at: dayOffsetIso(-4), updated_at: dayOffsetIso(-4) },
      { id: 'f-3', name: 'DPDP_Data_Inventory.xlsx', storage_path: 'uploads/u-eng-03/DPDP_Data_Inventory.xlsx', size_bytes: 284160, file_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', owner_id: 'u-eng-03', project_id: 'p-soc2-audit', folder: 'Compliance', permissions: 'Confidential', created_at: dayOffsetIso(-2), updated_at: dayOffsetIso(-2) },
    ],
    partners: [
      { id: 'part-1', name: 'Sahyadri Cloud Pvt. Ltd.', domain: 'Cloud hosting', stage: 'Active', priority: 'high', owner_id: 'u-gtm-11', deal_value: '₹18,00,000', primary_contact: 'Nikhil Bhat', contact_email: 'nikhil@sahyadricloud.example', notes: 'Hosting partner — Mumbai & Hyderabad regions, data stays in India.', next_step: 'Annual renewal in February', created_at: dayOffsetIso(-30), updated_at: nowIso() },
      { id: 'part-2', name: 'Kavach Security Labs', domain: 'Security audits', stage: 'Negotiation', priority: 'high', owner_id: 'u-admin-01', deal_value: '₹7,50,000', primary_contact: 'Shalini Menon', contact_email: 'shalini@kavachlabs.example', notes: 'External VAPT and DPDP readiness audit.', next_step: 'Finalise audit window in January', created_at: dayOffsetIso(-10), updated_at: nowIso() },
      { id: 'part-3', name: 'Arogya Group Health', domain: 'Health insurance', stage: 'Proposal', priority: 'medium', owner_id: 'u-hr-02', deal_value: '₹4,20,000', primary_contact: 'Neha Kulkarni', contact_email: 'neha@arogyahealth.example', notes: 'Group mediclaim — ₹5 L family floater incl. parents.', next_step: 'Compare top-up options', created_at: dayOffsetIso(-5), updated_at: nowIso() },
      { id: 'part-4', name: 'Mehta & Associates (CA)', domain: 'Accounts and tax', stage: 'Active', priority: 'medium', owner_id: 'u-fin-10', deal_value: '₹2,40,000', primary_contact: 'CA Rajesh Mehta', contact_email: 'rajesh@mehtaca.example', notes: 'Statutory audit, TDS returns (24Q) and GST filings.', next_step: 'Q3 24Q filing by 31 Jan', created_at: dayOffsetIso(-90), updated_at: nowIso() },
    ],
    partner_contacts: [
      { id: 'pc-1', partner_id: 'part-1', name: 'Nikhil Bhat', role: 'Account Director', email: 'nikhil@sahyadricloud.example', phone: '+91 98450 11223', created_at: dayOffsetIso(-30) },
    ],
    leave_requests: [
      { id: 'lv-1', user_id: 'u-des-04', leave_type: 'annual', start_date: dayOffsetDate(5), end_date: dayOffsetDate(8), total_days: 4, reason: 'Sister’s wedding in Nashik', status: 'pending', reviewer_id: null, reviewed_by: null, reviewed_at: null, created_at: dayOffsetIso(-1), updated_at: nowIso() },
      { id: 'lv-2', user_id: 'u-eng-03', leave_type: 'sick', start_date: dayOffsetDate(-10), end_date: dayOffsetDate(-9), total_days: 2, reason: 'Viral fever', status: 'approved', reviewer_id: 'u-hr-02', reviewed_by: 'u-hr-02', reviewed_at: dayOffsetIso(-10), review_comment: 'Get well soon, Arjun.', created_at: dayOffsetIso(-11), updated_at: dayOffsetIso(-10) },
      { id: 'lv-3', user_id: 'u-admin-01', leave_type: 'annual', start_date: dayOffsetDate(14), end_date: dayOffsetDate(16), total_days: 3, reason: 'Family trip to Rishikesh', status: 'approved', reviewer_id: 'u-ceo-06', reviewed_by: 'u-ceo-06', reviewed_at: dayOffsetIso(-2), review_comment: 'Approved — enjoy the Ganga aarti!', created_at: dayOffsetIso(-3), updated_at: dayOffsetIso(-2) },
      { id: 'lv-4', user_id: 'u-eng-12', leave_type: 'casual', start_date: dayOffsetDate(-1), end_date: dayOffsetDate(1), total_days: 3, reason: 'Moving house in Pune', status: 'approved', reviewer_id: 'u-mgr-07', reviewed_by: 'u-mgr-07', reviewed_at: dayOffsetIso(-6), review_comment: 'All the best with the move!', created_at: dayOffsetIso(-7), updated_at: dayOffsetIso(-6) },
      { id: 'lv-5', user_id: 'u-eng-08', leave_type: 'annual', start_date: dayOffsetDate(9), end_date: dayOffsetDate(10), total_days: 2, reason: 'New Year at home in Madurai', status: 'pending', reviewer_id: null, reviewed_by: null, reviewed_at: null, created_at: dayOffsetIso(0), updated_at: nowIso() },
    ],
    hr_onboarding: [
      { id: 'onb-1', user_id: 'u-int-05', start_date: dayOffsetDate(-18), status: 'in_progress', notes: 'MacBook Air issued; buddy: Arjun. Stipend ₹40,000/month.', created_by: 'u-hr-02', created_at: dayOffsetIso(-18), updated_at: nowIso() },
    ],
    hr_onboarding_items: [
      { id: 'oi-1', onboarding_id: 'onb-1', title: 'Profile completed (PAN, Aadhaar-masked, bank, UAN)', completed: true, position: 0, completed_at: dayOffsetIso(-17) },
      { id: 'oi-2', onboarding_id: 'onb-1', title: 'Workspace accounts & 2FA verified', completed: true, position: 1, completed_at: dayOffsetIso(-17) },
      { id: 'oi-3', onboarding_id: 'onb-1', title: 'Manager & buddy assigned', completed: true, position: 2, completed_at: dayOffsetIso(-16) },
      { id: 'oi-4', onboarding_id: 'onb-1', title: 'POSH & code-of-conduct acknowledgement', completed: true, position: 3, completed_at: dayOffsetIso(-15) },
      { id: 'oi-5', onboarding_id: 'onb-1', title: 'First 1:1 with manager', completed: false, position: 4, completed_at: null },
      { id: 'oi-6', onboarding_id: 'onb-1', title: 'First project and tasks assigned', completed: false, position: 5, completed_at: null },
    ],
    hr_offboarding: [],
    hr_offboarding_items: [],
    intern_plans: [
      { id: 'ip-1', user_id: 'u-int-05', mentor_id: 'u-eng-03', track: 'Full-stack & QA', start_date: dayOffsetDate(-18), end_date: dayOffsetDate(72), goals: ['Ship the Playwright E2E suite', 'Build payslip PDF export', 'Shadow 3 architecture reviews'], status: 'active', created_at: dayOffsetIso(-18), updated_at: nowIso() },
    ],
    intern_daily_logs: [
      { id: 'il-1', user_id: 'u-int-05', log_date: dayOffsetDate(-1), summary: 'Added tests for leave overlap with holidays and fixed a date bug around IST midnight.', blockers: 'None', hours_logged: 7.5, mood: 'energized', created_at: dayOffsetIso(-1) },
    ],
    notifications: [
      { id: 'n-1', user_id: 'u-admin-01', title: 'New leave request', subtitle: 'Ananya Deshpande requested 4 days of earned leave.', is_read: false, type: 'leave', link_url: '/people/hr', created_at: dayOffsetIso(-1) },
      { id: 'n-2', user_id: 'u-admin-01', title: 'Milestone completed', subtitle: 'New Regime TDS slabs marked done in Payroll Engine v3.', is_read: true, type: 'project', link_url: '/projects', created_at: dayOffsetIso(-3) },
      { id: 'n-3', user_id: 'u-admin-01', title: 'Payroll ready for approval', subtitle: 'December 2026 payroll (12 employees, ₹38.6 L net) is staged.', is_read: false, type: 'system', link_url: '/payroll', created_at: nowIso() },
    ],
    audit_logs: [
      { id: 'al-1', actor_id: 'u-admin-01', action: 'WORKSPACE_INITIALIZED', entity_type: 'system', entity_id: 'atlas-os', details: { environment: 'local' }, created_at: nowIso() },
      { id: 'al-2', actor_id: 'u-hr-02', action: 'HR_ONBOARDING_STARTED', entity_type: 'onboarding', entity_id: 'onb-1', details: { employee: 'Dev Kapoor' }, created_at: dayOffsetIso(-18) },
      { id: 'al-3', actor_id: 'u-hr-02', action: 'HR_LEAVE_APPROVED', entity_type: 'leave', entity_id: 'lv-2', details: { employee: 'Arjun Mehta', days: 2 }, created_at: dayOffsetIso(-10) },
    ],

    // ---------------- HRMS suite ----------------
    attendance_logs: [
      { id: 'att-1', user_id: 'u-admin-01', work_date: workday(1), clock_in: '09:24', clock_out: '18:51', work_mode: 'office', hours_worked: 9.5, status: 'completed', location: 'Bengaluru HQ · Indiranagar' },
      { id: 'att-2', user_id: 'u-admin-01', work_date: workday(2), clock_in: '09:41', clock_out: '18:35', work_mode: 'remote', hours_worked: 8.9, status: 'completed', location: 'Bengaluru, Karnataka' },
      { id: 'att-3', user_id: 'u-admin-01', work_date: workday(3), clock_in: '09:30', clock_out: '19:10', work_mode: 'focus', hours_worked: 9.7, status: 'completed', location: 'Bengaluru, Karnataka' },
      { id: 'att-4', user_id: 'u-admin-01', work_date: workday(4), clock_in: '09:15', clock_out: '17:50', work_mode: 'office', hours_worked: 8.6, status: 'completed', location: 'Bengaluru HQ · Indiranagar' },
      { id: 'att-5', user_id: 'u-admin-01', work_date: workday(5), clock_in: '10:05', clock_out: '18:20', work_mode: 'remote', hours_worked: 8.3, status: 'completed', location: 'Bengaluru, Karnataka' },
      { id: 'att-6', user_id: 'u-hr-02', work_date: dayOffsetDate(0), clock_in: '09:04', clock_out: null, work_mode: 'office', hours_worked: 0, status: 'clocked_in', location: 'Chennai · Guindy' },
      { id: 'att-7', user_id: 'u-mgr-07', work_date: dayOffsetDate(0), clock_in: '09:55', clock_out: null, work_mode: 'office', hours_worked: 0, status: 'clocked_in', location: 'Bengaluru HQ · Indiranagar' },
      { id: 'att-8', user_id: 'u-eng-03', work_date: dayOffsetDate(0), clock_in: '10:32', clock_out: null, work_mode: 'remote', hours_worked: 0, status: 'clocked_in', location: 'Mumbai · Powai' },
      { id: 'att-9', user_id: 'u-int-05', work_date: dayOffsetDate(0), clock_in: '10:15', clock_out: null, work_mode: 'office', hours_worked: 0, status: 'clocked_in', location: 'Gurugram · Cyber City' },
      { id: 'att-10', user_id: 'u-eng-08', work_date: dayOffsetDate(0), clock_in: '09:48', clock_out: null, work_mode: 'focus', hours_worked: 0, status: 'clocked_in', location: 'Chennai · OMR' },
      { id: 'att-11', user_id: 'u-ta-09', work_date: dayOffsetDate(0), clock_in: '09:20', clock_out: null, work_mode: 'office', hours_worked: 0, status: 'clocked_in', location: 'Hyderabad · HITEC City' },
      { id: 'att-12', user_id: 'u-des-04', work_date: dayOffsetDate(0), clock_in: '10:02', clock_out: null, work_mode: 'remote', hours_worked: 0, status: 'clocked_in', location: 'Pune · Baner' },
      { id: 'att-13', user_id: 'u-fin-10', work_date: dayOffsetDate(0), clock_in: '09:35', clock_out: null, work_mode: 'office', hours_worked: 0, status: 'clocked_in', location: 'Kolkata · Salt Lake' },
    ],
    leave_balances: [
      { id: 'lb-1', user_id: 'u-admin-01', leave_type: 'annual', total_days: 18, used_days: 6, pending_days: 0 },
      { id: 'lb-2', user_id: 'u-admin-01', leave_type: 'sick', total_days: 12, used_days: 1, pending_days: 0 },
      { id: 'lb-3', user_id: 'u-admin-01', leave_type: 'casual', total_days: 8, used_days: 3, pending_days: 0 },
      { id: 'lb-4', user_id: 'u-admin-01', leave_type: 'unpaid', total_days: 10, used_days: 0, pending_days: 0 },
    ],
    payroll_runs: [
      { id: 'pr-dec26', period: 'December 2026', pay_date: '2026-12-31', employees_count: 12, gross_total: 5185000, tax_total: 1318000, net_total: 3867000, status: 'ready_for_approval', approved_by: null },
      { id: 'pr-nov26', period: 'November 2026', pay_date: '2026-11-30', employees_count: 12, gross_total: 5740000, tax_total: 1452000, net_total: 4288000, status: 'disbursed', approved_by: 'Vikram Rao' },
      { id: 'pr-oct26', period: 'October 2026', pay_date: '2026-10-31', employees_count: 11, gross_total: 4890000, tax_total: 1241000, net_total: 3649000, status: 'disbursed', approved_by: 'Vikram Rao' },
      { id: 'pr-sep26', period: 'September 2026', pay_date: '2026-09-30', employees_count: 11, gross_total: 4890000, tax_total: 1239000, net_total: 3651000, status: 'disbursed', approved_by: 'Vikram Rao' },
    ],
    payslips: [
      slip('ps-dec26', 'u-admin-01', 'December 2026', '2026-12-31', 350000, 110000, 0, 'scheduled', '4821'),
      slip('ps-nov26', 'u-admin-01', 'November 2026', '2026-11-30', 350000, 110000, 75000, 'paid', '4821'),
      slip('ps-oct26', 'u-admin-01', 'October 2026', '2026-10-31', 350000, 110000, 0, 'paid', '4821'),
      slip('ps-sep26', 'u-admin-01', 'September 2026', '2026-09-30', 350000, 110000, 0, 'paid', '4821'),
      slip('ps-dec26-hr', 'u-hr-02', 'December 2026', '2026-12-31', 210000, 65000, 0, 'scheduled', '7710'),
      slip('ps-dec26-in', 'u-int-05', 'December 2026', '2026-12-31', 40000, 0, 0, 'scheduled', '3092'),
    ],
    performance_goals: [
      { id: 'okr-1', owner_id: 'u-admin-01', title: 'Launch Payroll Engine v3 for 50 customers', cycle: 'Q3 FY27', scope: 'Company', progress: 78, status: 'on_track', key_results: ['TDS accuracy ≥ 99.9% vs CA review', 'Bank file exports for 5 banks', '< 2 support tickets per payroll run'] },
      { id: 'okr-2', owner_id: 'u-hr-02', title: 'Offer-to-join ratio above 85%', cycle: 'Q3 FY27', scope: 'People Ops', progress: 88, status: 'on_track', key_results: ['Offer within 48h of final round', 'Pre-joining engagement for every hire'] },
      { id: 'okr-3', owner_id: 'u-eng-03', title: 'DPDP Act compliance before the audit', cycle: 'Q3 FY27', scope: 'Security', progress: 54, status: 'at_risk', key_results: ['100% PII fields mapped to purpose', 'Consent logs for all employee data', 'Breach drill completed'] },
      { id: 'okr-4', owner_id: 'u-gtm-11', title: 'Sign 12 CA-firm channel partners', cycle: 'Q3 FY27', scope: 'Growth', progress: 67, status: 'on_track', key_results: ['8 partners live in Tier-2 cities', '₹1.2 Cr partner-sourced pipeline'] },
    ],
    performance_reviews: [
      { id: 'rev-1', employee_id: 'u-admin-01', reviewer_id: 'u-ceo-06', cycle: 'H1 FY27 review', self_status: 'submitted', manager_status: 'in_review', rating: 'Exceeds (4.6 / 5)', due_date: dayOffsetDate(6) },
      { id: 'rev-2', employee_id: 'u-des-04', reviewer_id: 'u-mgr-07', cycle: 'H1 FY27 review', self_status: 'submitted', manager_status: 'completed', rating: 'Outstanding (4.9 / 5)', due_date: dayOffsetDate(6) },
      { id: 'rev-3', employee_id: 'u-int-05', reviewer_id: 'u-eng-03', cycle: '30-day intern check-in', self_status: 'pending', manager_status: 'scheduled', rating: 'Pending', due_date: dayOffsetDate(12) },
      { id: 'rev-4', employee_id: 'u-eng-08', reviewer_id: 'u-mgr-07', cycle: 'H1 FY27 review', self_status: 'submitted', manager_status: 'in_review', rating: 'Pending calibration', due_date: dayOffsetDate(6) },
    ],
    kudos: [
      { id: 'kd-1', from_id: 'u-hr-02', to_id: 'u-des-04', badge: 'Craftsmanship', message: 'The new payslip design is so clear even my father understood his TDS 😄', created_at: dayOffsetIso(-1) },
      { id: 'kd-2', from_id: 'u-ceo-06', to_id: 'u-admin-01', badge: 'Ownership', message: 'Shipped New Regime support a week before Budget changes kicked in. Shabaash!', created_at: dayOffsetIso(-2) },
      { id: 'kd-3', from_id: 'u-mgr-07', to_id: 'u-eng-08', badge: 'Teamwork', message: 'Stayed back to fix the Form 16 edge case for leavers. Legend.', created_at: dayOffsetIso(-4) },
    ],
    job_openings: [
      { id: 'job-1', title: 'Senior Backend Engineer (Go)', department: 'Engineering', location: 'Bengaluru · Hybrid', type: 'Full-time · ₹32–45 LPA', applicants_count: 18, status: 'open', hiring_manager: 'Priya Nair' },
      { id: 'job-2', title: 'HR Business Partner', department: 'People Operations', location: 'Chennai · Hybrid', type: 'Full-time · ₹14–20 LPA', applicants_count: 11, status: 'open', hiring_manager: 'Meera Iyer' },
      { id: 'job-3', title: 'Product Designer', department: 'Product & Design', location: 'Pune · Remote (India)', type: 'Full-time · ₹18–26 LPA', applicants_count: 24, status: 'open', hiring_manager: 'Ananya Deshpande' },
    ],
    candidates: [
      { id: 'cand-1', name: 'Sneha Reddy', email: 'sneha.reddy@example.com', role_title: 'Senior Backend Engineer (Go)', job_id: 'job-1', stage: 'offer', score: 94, experience: '7 yrs · Razorpay-scale payments infra', applied_at: dayOffsetDate(-12) },
      { id: 'cand-2', name: 'Rahul Verma', email: 'rahul.verma@example.com', role_title: 'Senior Backend Engineer (Go)', job_id: 'job-1', stage: 'technical', score: 89, experience: '6 yrs · Go, Postgres, Kafka', applied_at: dayOffsetDate(-8) },
      { id: 'cand-3', name: 'Divya Pillai', email: 'divya.pillai@example.com', role_title: 'HR Business Partner', job_id: 'job-2', stage: 'screening', score: 86, experience: '5 yrs · HRBP at a Chennai SaaS', applied_at: dayOffsetDate(-4) },
      { id: 'cand-4', name: 'Mohammed Irfan', email: 'irfan.m@example.com', role_title: 'Product Designer', job_id: 'job-3', stage: 'applied', score: 82, experience: '4 yrs · fintech design, Bengaluru', applied_at: dayOffsetDate(-1) },
      { id: 'cand-5', name: 'Tanvi Shah', email: 'tanvi.shah@example.com', role_title: 'Product Designer', job_id: 'job-3', stage: 'technical', score: 91, experience: '5 yrs · design systems, Ahmedabad', applied_at: dayOffsetDate(-6) },
      { id: 'cand-6', name: 'Gaurav Singh', email: 'gaurav.singh@example.com', role_title: 'Senior Backend Engineer (Go)', job_id: 'job-1', stage: 'hired', score: 92, experience: '8 yrs · infra at a Noida unicorn', applied_at: dayOffsetDate(-30) },
    ],
    expense_claims: [
      { id: 'exp-1', user_id: 'u-des-04', title: 'Pune → Bengaluru flight for design sprint', category: 'Travel', amount: 6840, currency: 'INR', submitted_at: dayOffsetDate(-3), status: 'pending', receipt_ref: 'REC-8841' },
      { id: 'exp-2', user_id: 'u-eng-03', title: 'GopherCon India 2026 pass', category: 'Learning', amount: 12500, currency: 'INR', submitted_at: dayOffsetDate(-9), status: 'approved', receipt_ref: 'REC-8790' },
      { id: 'exp-3', user_id: 'u-gtm-11', title: 'Partner dinner — CA firms, Gurugram', category: 'Client meals', amount: 9320, currency: 'INR', submitted_at: dayOffsetDate(-2), status: 'pending', receipt_ref: 'REC-8853' },
      { id: 'exp-4', user_id: 'u-admin-01', title: 'Broadband — December (ACT Fibernet)', category: 'Internet', amount: 1499, currency: 'INR', submitted_at: dayOffsetDate(-5), status: 'approved', receipt_ref: 'REC-8822' },
    ],
    it_assets: [
      { id: 'ast-1', tag: 'ATL-MBP-014', name: 'MacBook Pro 14" M4 Pro', category: 'Laptop', assigned_to: 'u-admin-01', serial: 'C02YM4P014', status: 'assigned', warranty_end: '2028-01-15' },
      { id: 'ast-2', tag: 'ATL-MON-029', name: 'Dell UltraSharp 27" 4K', category: 'Monitor', assigned_to: 'u-des-04', serial: 'DU27K029', status: 'assigned', warranty_end: '2027-04-20' },
      { id: 'ast-3', tag: 'ATL-SEC-041', name: 'YubiKey 5C NFC', category: 'Security key', assigned_to: 'u-eng-03', serial: 'YK5C-99241', status: 'assigned', warranty_end: '2029-03-10' },
      { id: 'ast-4', tag: 'ATL-MBA-052', name: 'MacBook Air 13" M4', category: 'Laptop', assigned_to: 'u-int-05', serial: 'C02YM4A052', status: 'assigned', warranty_end: '2028-11-01' },
      { id: 'ast-5', tag: 'ATL-LAT-060', name: 'Lenovo ThinkPad T14 Gen 5', category: 'Laptop', assigned_to: null, serial: 'PF4T14G5060', status: 'in_stock', warranty_end: '2029-01-01' },
      { id: 'ast-6', tag: 'ATL-MBP-061', name: 'MacBook Pro 14" M4', category: 'Laptop', assigned_to: 'u-eng-08', serial: 'C02YM4P061', status: 'assigned', warranty_end: '2028-06-30' },
      { id: 'ast-7', tag: 'ATL-PHN-007', name: 'iPhone 15 (test device)', category: 'Mobile', assigned_to: null, serial: 'IP15T007', status: 'maintenance', warranty_end: '2026-12-31' },
    ],
    hr_documents: [
      { id: 'hrd-1', user_id: 'u-admin-01', title: 'POSH policy acknowledgement 2026', category: 'Policy', updated_at: '2026-11-15', status: 'acknowledged', mandatory: true },
      { id: 'hrd-2', user_id: 'u-admin-01', title: 'Revised NDA & IP assignment', category: 'Legal', updated_at: '2026-12-01', status: 'pending_signature', mandatory: true },
      { id: 'hrd-3', user_id: 'u-admin-01', title: 'Increment letter — FY 2026–27', category: 'Compensation', updated_at: '2026-04-01', status: 'acknowledged', mandatory: false },
      { id: 'hrd-4', user_id: 'u-admin-01', title: 'Form 12BB — investment declaration', category: 'Tax', updated_at: dayOffsetDate(-2), status: 'pending_signature', mandatory: true },
    ],
  };
}
