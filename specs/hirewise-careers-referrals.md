# Hirewise: careers site + employee referrals

**Status:** spec, not built · **Owner:** By HVT · **Plugs into:** Atlas Hiring (premium add-on)
**Working name:** "Hirewise". Check that the name and domain are free before launch.

---

## 1. What it is

Hirewise gives every company a **beautiful public careers site** in minutes: job pages, an apply form and resume upload. It also runs an **employee referral programme**: personal referral links, referral tracking, bonuses and a leaderboard.

Plugged into Atlas, open roles in Atlas publish to the careers site, every applicant lands straight in Atlas → Hiring as a candidate, and referrals credit the employee who referred them.

**Why it matters:** LinkedIn's job API is partner-only, and Naukri and Wellfound have no open API. Instead of pulling candidates from job boards, Hirewise brings candidates to you. Its job pages also carry Google's `JobPosting` structured data, so roles can appear in **Google's job search results for free**.

**Who it's for**
- Startups and SMBs that have no careers page, or a Notion page with a Google Form.
- HR teams that run referral bonuses on WhatsApp and spreadsheets.

**What it is not**
- Not a full applicant tracking system. Pipeline stages, interviews and offers stay in Atlas Hiring.
- It doesn't post to paid job boards.

---

## 2. Core ideas

1. **The careers site is the product.** It has to look better than what companies would build themselves: fast, mobile-first, on-brand, with a custom subdomain.
2. **Every applicant has a source**: direct, a referral link, LinkedIn share, the Google Jobs listing, or a campus link. Sources come from tracked links (`?ref=` / UTM).
3. **Referrals are credited once, fairly.** The first referral wins within a 90-day window per candidate email. Bonus status follows the candidate's stage: hired → payable after the probation days.
4. **Consent first (DPDP Act).** Applicants agree to data use and retention, and the company can delete candidate data on request.

---

## 3. Features

### 3.1 Careers site builder
- A company page with logo, cover image, brand colour, an "about us" section, perks, office locations, team photos, and a "life at" section with images or a video link.
- **Custom subdomain** `acme.hirewise.app`, plus optional custom domain (CNAME, later).
- **3 polished themes**, all mobile-first and fast. Choose from the Atlas-style dark theme or light themes.
- **Embeddable widget**: `<script>` that lists open roles on the company's own website.
- **SEO:** each job page has `JobPosting` JSON-LD (title, description, location, employment type, salary range when given, `datePosted`, `validThrough`). That makes it eligible for Google's job search.
- An open-graph image generated per job for nice share previews on LinkedIn and WhatsApp.

### 3.2 Jobs
- Create and edit jobs with title, department, location(s) or remote, type (full-time, intern, contract), experience range, **salary range in ₹ LPA** (optional, show or hide), description (rich text), and must-have skills.
- Statuses: `draft → published → paused → closed`. "Closing soon" badge when `validThrough` is near.
- **Screening questions** per job: short text, yes/no, single choice, number (for example notice period in days), current/expected CTC.
- **Knockout rules** (optional), e.g. "notice period > 90 days → flag".

### 3.3 Apply flow
- Name, email, phone, city, LinkedIn/GitHub/portfolio, **resume upload (PDF/DOCX, max 5 MB)**, and the screening answers.
- **Notice period and current/expected CTC** fields: standard in India and always asked.
- **Spam protection**: a honeypot field, rate limits by IP, and Cloudflare Turnstile (free).
- **Duplicate detection** by email + job.
- An **email to the applicant** saying "We got your application", plus a status page link where they can see "Received / In review / Closed".
- **Consent checkbox** with the company's retention period (default 12 months).

### 3.4 Referrals
- Every employee gets a **personal referral link per job** (or a general one), e.g. `acme.hirewise.app/r/ananya-7k2/backend-engineer`.
- **"Refer someone" form**: the employee enters the friend's name, email and resume. The friend gets an email: "Ananya referred you for Backend Engineer at Acme."
- **Bonus rules per company**: amount per level/department (in ₹), payout condition (hired + N days of probation), and a cap per employee.
- Referral status shown to the referrer: `submitted → in process → hired → bonus pending → bonus paid` (or `not selected`, with no reason shown, for privacy).
- **Leaderboard**: top referrers this quarter, by hires and by referrals. It can be switched off per company.
- **Share kit**: a copy button plus prefilled LinkedIn and WhatsApp share text. These are plain share links (`wa.me/?text=`), not the paid WhatsApp API.

### 3.5 Candidate inbox (lightweight)
- A list of applicants per job with source, answers, resume preview and a quick **shortlist / reject** action.
- When connected to Atlas, the full pipeline happens in Atlas; Hirewise only shows a read-only status.

### 3.6 Analytics
- Per job: views, apply starts, applications and conversion rate.
- **Source breakdown**: direct, referral, Google Jobs, LinkedIn, campus.
- **Referral programme**: referrals, hires from referrals, bonus spend, and time to hire for referred vs. other candidates.

### 3.7 Campus hiring (phase 3)
- A campus drive page per college with a deadline, tracked as its own source.
- Bulk import of a CSV of students from the placement cell.

### 3.8 Roles
| Role | Can do |
|---|---|
| Owner / Admin | Site, jobs, bonus rules, analytics, team |
| Recruiter | Jobs, candidate inbox |
| Hiring manager | Their jobs and candidates only |
| Employee | Referral links, refer form, own referral status, leaderboard |

---

## 4. Screens
1. Public: careers home, job list (filters: department, location, type), job page, apply form, application received, application status, referral landing ("Ananya referred you").
2. Admin: dashboard, jobs list + editor, screening questions, site builder (live preview), referral settings (bonus rules), candidate inbox, analytics, team, API keys and webhooks.
3. Employee: "My referrals" with links per job, a refer form, my referral statuses and the leaderboard.

---

## 5. Tech stack
Same as Duedate: Next.js + TypeScript, Supabase (Postgres, Auth, Storage, RLS), Vercel, and a daily cron.
Also: `next/og` for share images, Cloudflare Turnstile (free) for spam, and a rich-text editor (Tiptap, free).
The public pages must be **server-rendered and fast** (no client-only rendering), so search engines read the JSON-LD.

---

## 6. Data model
```text
organisations      id, name, slug, logo_url, brand_color, theme, about, perks JSONB, custom_domain, created_at
memberships        id, org_id, user_id, role (owner|admin|recruiter|hiring_manager|employee), created_at
jobs               id, org_id, external_ref (Atlas job_openings.id), title, department, locations[], remote (bool),
                   employment_type, experience_min, experience_max, salary_min_lpa, salary_max_lpa, show_salary,
                   description_html, skills[], status (draft|published|paused|closed),
                   published_at, valid_through, hiring_manager_id, created_at, updated_at
screening_questions id, job_id, kind (text|yes_no|choice|number|ctc|notice_days), label, options[], required, knockout JSONB, position
applicants         id, org_id, job_id, name, email, phone, city, links JSONB, resume_path, answers JSONB,
                   notice_days, current_ctc_lpa, expected_ctc_lpa,
                   source (direct|referral|google_jobs|linkedin|campus|other), source_detail, referral_id,
                   status (received|in_review|shortlisted|rejected|hired|withdrawn), external_ref (Atlas candidates.id),
                   consent_at, retain_until (date), created_at
                   UNIQUE (job_id, lower(email))
referral_links     id, org_id, employee_id, job_id (nullable = general), code, clicks, created_at
referrals          id, org_id, job_id, referrer_id, candidate_email, candidate_name, applicant_id, note,
                   status (submitted|in_process|hired|bonus_pending|bonus_paid|not_selected|expired),
                   credited_until (date, +90 days), bonus_amount, bonus_payable_on, paid_on, created_at
bonus_rules        id, org_id, department (nullable), level (nullable), amount_inr, probation_days, cap_per_employee
page_views         id, org_id, job_id, source, day (date), views, apply_starts   -- daily rollup, no personal data
api_keys / webhook_endpoints / webhook_deliveries / audit_log   -- same as Duedate (prefix 'hw_live_')
```

---

## 7. API + webhooks (the plug-in contract)
Auth: `Authorization: Bearer hw_live_…` (hashed, shown once, scoped to the organisation).

```
GET   /api/v1/me
PUT   /api/v1/jobs/:external_ref          ← Atlas upserts a job (title, department, location, type, description, status)
GET   /api/v1/jobs?status=published
GET   /api/v1/applicants?since=2026-12-01&job_ref=…
PATCH /api/v1/applicants/:id              ← Atlas pushes status back { status, external_ref }
GET   /api/v1/referrals?status=hired,bonus_pending
PATCH /api/v1/referrals/:id               ← { status: 'bonus_paid', paid_on }
PUT   /api/v1/employees/:email            ← Atlas syncs employees so they get referral links { name, department, active }
```

| Webhook event | When |
|---|---|
| `applicant.created` | New application (payload includes a signed resume URL that expires in 1 hour) |
| `referral.created` | An employee referred someone |
| `referral.bonus_due` | A referred hire passed probation |
| `job.closed` | The job's `valid_through` date passed or it was closed |

Signing: `X-Hirewise-Signature: sha256=<HMAC>`, 3 retries.

---

## 8. How it plugs into Atlas

Atlas already has `job_openings` (title, department, location, type, applicants_count, status, hiring_manager) and `candidates` (name, email, role_title, job_id, stage: applied → screening → technical → offer → hired, score, experience, applied_at).

1. **Registry**: add `'hirewise'` to the `org_extensions` check (new migration) and to `ExtensionId` / `EXTENSIONS` (surface: Hiring & Assets). Connect with a `hw_live_` key, as with Leadwise.
2. **Jobs out**: when a `job_openings` row is created or changed with status `open`, the extensions function calls `PUT /api/v1/jobs/:id`. Closing it in Atlas closes it on the careers site.
3. **Applicants in**: a new edge function, `hirewise-webhook`, receives `applicant.created`, checks the signature, and inserts into `candidates` (`stage = 'applied'`, `job_id`, `applied_at`). It copies the resume into Atlas storage and bumps `job_openings.applicants_count`. It also stores the Hirewise id so it isn't inserted twice.
   - Add columns to `candidates`: `source TEXT`, `referred_by UUID REFERENCES profiles(id)`, `external_ref TEXT UNIQUE`, `resume_path TEXT`.
4. **Status back**: when a candidate's `stage` changes in Atlas, `PATCH /api/v1/applicants/:id` so the applicant's status page and the referrer's status update. `hired` sets `referrals.status = 'hired'`.
5. **Employees**: sync active `profiles` (name, email, department) to Hirewise, so every Atlas user gets referral links without a separate sign-up.
6. **Where it shows in Atlas**:
   - **Hiring**: a "Careers site" card (live / views this week / applications) with a link to the public site, a source badge on each candidate ("Referral · Ananya"), and an upsell for admins when not connected.
   - **My Work**: an "Open roles — refer a friend" card with the employee's referral links and "you've referred 2 · 1 hired".
   - **Payroll**: `referral.bonus_due` creates a pending bonus line for the referrer in the next payroll run (HR approves it).
   - **Notifications**: "New applicant for Backend Engineer" for the hiring manager.
7. **Mock mode**: demo careers stats, three applicants (one referral) and a leaderboard in `mockExtensions.ts`.

---

## 9. Build plan

### Phase 1: careers site (2–3 weeks)
- Organisations, team, site builder (one theme), jobs CRUD, public job list + job page with JSON-LD, apply form with resume upload, Turnstile, confirmation email, and the candidate inbox.

**Done when:** a company can publish a job, the job page validates in Google's Rich Results Test, someone can apply from a phone, and the recruiter sees the application with the resume.

### Phase 2: referrals (1–2 weeks)
- Referral links, refer form, attribution (90-day first-touch), bonus rules, statuses and the leaderboard.

**Done when:** an employee shares a link, a friend applies through it, the referral shows on the employee's page, and marking the candidate hired moves the bonus to "pending until day N".

### Phase 3: Atlas + polish (1–2 weeks)
- API, webhooks, everything in §8, analytics, 2 more themes, the embeddable widget, and campus drives.

---

## 10. Rules for building it
- Public pages are server-rendered. Test them with JavaScript off.
- Resumes go in a **private bucket**, behind short-lived signed URLs. Never public links.
- **Rate-limit** the apply endpoint and check file types by content, not just the extension.
- Store salaries as **LPA numbers**, formatted in en-IN.
- Delete applicant data automatically after `retain_until` (daily cron), and log it.
- Never show a referrer *why* a candidate was rejected.
- Match the Atlas design language, with "by HVT" in the admin footer. On public careers pages, show only a small "Powered by Hirewise" link (the company's brand leads there).

## 11. Open questions
1. Name and domain. 2. Free plan limits (e.g. 3 open jobs)? 3. Custom domains in v1 or later? 4. Should referral bonuses be paid through Atlas payroll only, or tracked manually too?
