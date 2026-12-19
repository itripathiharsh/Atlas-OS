# Duedate: statutory compliance calendar for Indian companies

**Status:** spec, not built · **Owner:** By HVT · **Plugs into:** Atlas (premium add-on), alongside Leadwise and Recap
**Working name:** "Duedate". Check that the name and domain are free before launch.

---

## 1. What it is

Duedate is a standalone web app that knows every statutory deadline an Indian company has to meet (PF, ESI, TDS, professional tax, labour welfare fund, returns, renewals). It works out which ones apply to your company, puts them on a calendar with owners, reminds people before they're due, and keeps the challan and acknowledgement as proof.

Plugged into Atlas, it shows "3 filings due this week" on HR Ops and the CEO screen. It also warns Payroll when last month's PF or TDS hasn't been filed, using the headcount and payroll numbers Atlas already has.

**Who it's for**
- HR and finance people at Indian companies with 10–1,000 staff, who track this in Excel today.
- Founders who want to know nothing is about to be late.
- **CAs and payroll consultants** who handle 20–200 client companies each. They're the best route to market: one CA brings many companies.

**What it is not**
- It doesn't file anything with the government and holds no portal logins. People file on the official portals and then mark the item filed in Duedate, with proof.
- It doesn't calculate tax or payroll. Atlas does payroll; Duedate tracks the deadlines.
- It isn't legal advice. Every rule shows its source and the date it was last checked.

---

## 2. Core ideas (read this first)

1. **Rules are data, not code.** Every deadline is a row in a `rules` table with a source link and a "verified on" date. When the law or a state rule changes, you edit data, not code. This matters because the four Labour Codes, and state notifications, keep changing filings.
2. **Rule → obligation.** A *rule* is "TDS deposit is due on the 7th of the next month". An *obligation* is one dated instance of it: "TDS for November 2026, due 7 Dec 2026, for Acme Pvt Ltd". Obligations are generated from rules for each financial year.
3. **Applicability decides what shows up.** A company with 8 staff doesn't see ESI, and a company with no one in Karnataka doesn't see Karnataka PT. The app asks a few questions, or reads Atlas's data, and works out which rules apply.
4. **Extensions are first-class.** The government often extends due dates by notification. An admin records an extension once, globally, with the circular link, and every affected obligation moves.
5. **Proof or it didn't happen.** "Filed" needs a challan or acknowledgement number, the date and an uploaded file, so the vault becomes the audit trail.

---

## 3. Features

### 3.1 Company setup
- Organisation with one or more **entities** (legal companies). Each entity has its legal name, PAN, TAN, GSTIN(s), PF establishment code, ESI code and CIN (optional).
- **Locations / branches** by state. State drives professional tax, labour welfare fund and Shops & Establishment rules.
- **Headcount per state and per wage band**, entered by hand or synced from Atlas. It decides PF and ESI applicability.
- Financial year: April–March, fixed.

### 3.2 Applicability wizard
- Under 10 questions: number of employees, states with staff, whether anyone earns under the ESI wage ceiling, whether the company is registered under GST, company or LLP, and so on.
- Shows the result as "**These 14 obligations apply to you**", with the reason for each. Example: "ESI applies because you have 12 employees earning ≤ ₹21,000/month."
- The user can switch individual rules on or off, with a reason (for example "exempted establishment").
- Re-runs automatically when headcount changes, whether entered by hand or synced from Atlas.

### 3.3 Rule library (admin-maintained)
- Each rule has its category, authority, frequency, due-day formula, applicability condition, form or return name, penalty note, **source URL** and **verified-on date**.
- A **"Needs review" flag**: rules not verified in the last 180 days show a warning to admins.
- **Versioned**: editing a rule creates a new version. Past obligations keep the version they were made from.
- **Packs** group rules (see §7):
  - **Payroll & labour pack**: the MVP.
  - **Direct tax pack**: advance tax, TDS returns.
  - **GST pack**: later.
  - **Corporate / ROC pack**: later.

### 3.4 Obligation calendar
- **Month calendar, list, and board (by status) views.**
- Filters: entity, state, category, owner and status.
- Colour by status: upcoming, due this week, overdue, filed, verified, not applicable.
- **This-week strip** at the top: what's due in the next 7 days.
- Each obligation's page shows the rule, the period (for example "Nov 2026"), the due date (and the original date, if extended), owner, reviewer, status, proof, comments and history.

### 3.5 Owners, reviewers and reminders
- Every obligation has an **owner** (who files) and an optional **reviewer** (who checks).
- **Default owners per category.** For example, all PF items go to Meera, so new obligations are assigned automatically.
- **Reminders** to the owner at T-7, T-3, T-1 and on the due day. When overdue, the owner gets a reminder and the reviewer and admins are escalated to. The schedule is configurable per organisation.
- Delivery by email, in-app, and through the Atlas notifications feed when connected.
- A weekly digest every Monday at 09:00 IST: "This week: 4 due, 1 overdue."

### 3.6 Filing workflow
- Statuses: `upcoming → in_progress → filed → verified`, plus `late_filed` (filed after the due date), `not_applicable` (with reason) and `skipped` (with reason, for example "nil return").
- **Mark filed** requires the filed date, a reference (challan no., acknowledgement no. or TRRN), the amount paid, and at least one proof file (PDF or image, max 10 MB).
- **Verify**: the reviewer confirms, and the item locks. Unlocking needs an admin and is logged.
- Filed after the due date → `late_filed` automatically, with a delay in days.

### 3.7 Penalty and interest estimator
- For overdue and late items, shows an **estimate** of interest and late fees from the rule's penalty fields. For example, late TDS deposit is interest at 1.5% a month; a late TDS return carries a ₹200/day fee capped at the TDS amount.
- Always labelled "Estimate — confirm with your CA". The numbers are stored on the rule, never hard-coded.

### 3.8 Government extensions
- A super-admin screen records an extension: which rule(s), which period, the new due date, a circular link and a note.
- Applies to every tenant's matching obligations. Each shows "Extended from 7 Dec to 15 Dec · CBDT circular".
- Reminders reschedule themselves.

### 3.9 Document vault
- Every proof file is stored by **entity → FY → category → period**.
- Search by reference number, period or form.
- **Auditor export**: one ZIP for a FY with every proof and a CSV index.

### 3.10 Dashboard
- **Compliance score** for the FY: the share of obligations filed on time. Shown as a ring.
- Counts: due this week, overdue, filed this month, late this FY.
- **12-month heatmap** (April→March) with each month coloured by its worst status.
- **Upcoming list** and **recent activity**.

### 3.11 CA / consultant mode (big for go-to-market)
- One CA account manages **many client organisations**, with a switcher.
- A **cross-client view**: "Everything due this week across all 40 clients", sortable by client.
- A client invites their CA with a **"CA" role**: can file and verify, but can't change company settings.
- Per-client branding on the reports the CA exports (logo, firm name).

### 3.12 Calendar feed
- A private **iCal (.ics) URL** for each user or organisation, so obligations show up in Google Calendar or Outlook. Free, and people love it.

### 3.13 Reports
- **PDF/CSV compliance report** for a date range: what was due, when it was filed, by whom, and the reference numbers.
- **Late filings report** with penalty estimates.
- **Board pack summary**: a one-page compliance status for the quarter.

### 3.14 Roles

| Role | Can do |
|---|---|
| Owner | Everything, billing, delete organisation |
| Admin | Settings, entities, rules on/off, assign, verify |
| Preparer | File items assigned to them, upload proof |
| Reviewer | Verify filed items |
| CA (external) | File and verify across the organisations they're invited to; no settings |
| Viewer | Read-only (founders, auditors) |

### 3.15 Audit log
- Every status change, edit, upload, verify, unlock and extension is recorded with who, what, when and the before and after values.

### 3.16 Public API + webhooks (for Atlas, and anyone)
- See §8. This is what makes it a plug-in.

---

## 4. Screens

1. **Sign up / sign in.** Email + password, plus Google sign-in (free).
2. **Onboarding:** create organisation → entity details → states → applicability wizard → "Here are your 14 obligations" → invite team.
3. **Dashboard** (§3.10).
4. **Calendar** with month, list and board tabs (§3.4).
5. **Obligation detail:** a drawer or page with the filing form, proof, comments and history.
6. **Vault** (§3.9).
7. **Reports** (§3.13).
8. **Settings:** entities, locations, headcount, default owners, reminder schedule, team & roles, API keys, webhooks, iCal link.
9. **CA workspace:** client switcher and cross-client week view (§3.11).
10. **Super-admin:** rule library, rule versions, extensions, "needs review" queue (only you, the HVT team, see this).

Design: match the Atlas look (dark stage, saffron accents, Kesar kit) so it feels like part of the same family. Use the same "by HVT" signature in the footer.

---

## 5. Tech stack (all free tiers to start)

| Part | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | Same as Leadwise; you know it. |
| DB + auth + storage | Supabase (Postgres, Auth, Storage, RLS) | Free tier is enough at the start; RLS keeps tenants apart. |
| ORM | Prisma *or* Supabase client | Prisma if you're copying Leadwise patterns. |
| Hosting | Vercel (or Cloudflare Pages) | Free tier. |
| Scheduled jobs | Vercel Cron *or* Supabase `pg_cron` | Generate obligations, send reminders, mark overdue. Run at 07:00 IST daily. |
| Email | Any SMTP (Gmail SMTP for testing), or a provider's free tier | Reminders and digests. |
| PDF reports | `@react-pdf/renderer` or a headless print route | No paid service. |
| Dates | `date-fns` + `date-fns-tz` with **Asia/Kolkata** everywhere | Deadlines are IST dates. Store due dates as `DATE`, not timestamps. |

---

## 6. Data model

Tenant isolation: every tenant table has `org_id`, and Supabase RLS limits rows to members of that organisation.

```text
organisations        id, name, plan, created_at
memberships          id, org_id, user_id, role (owner|admin|preparer|reviewer|ca|viewer), created_at
entities             id, org_id, legal_name, type (pvt_ltd|llp|partnership|proprietor|other),
                     pan, tan, gstin[], pf_code, esi_code, cin, created_at
locations            id, org_id, entity_id, state_code (e.g. MH, KA, TN), city, is_registered_office
headcount_snapshots  id, org_id, entity_id, state_code, as_of (date), total, esi_eligible (≤ wage ceiling),
                     source (manual|atlas)

rule_packs           id, key (payroll_labour|direct_tax|gst|roc), name
rules                id, pack_id, key (e.g. 'tds_deposit_monthly'), version, title, authority (EPFO|ESIC|CBDT|State),
                     category (pf|esi|tds|pt|lwf|tax_return|renewal|other),
                     state_code (null = national),
                     frequency (monthly|quarterly|half_yearly|annual|event),
                     due_rule JSONB,          -- see §6.1
                     applies_when JSONB,      -- see §6.2
                     form_name, portal_url, penalty JSONB, notes,
                     source_url, verified_on (date), is_active, created_at
rule_extensions      id, rule_key, period_label, original_due, new_due, circular_url, note, created_by, created_at

org_rule_settings    org_id, rule_key, enabled (bool), reason, default_owner_id, default_reviewer_id

obligations          id, org_id, entity_id, rule_key, rule_version, period_label ('2026-11' | '2026-Q3' | 'FY2026-27'),
                     period_start, period_end, due_date (DATE), original_due_date,
                     status (upcoming|in_progress|filed|late_filed|verified|not_applicable|skipped),
                     owner_id, reviewer_id, filed_on, reference_no, amount_paid, delay_days,
                     verified_by, verified_on, locked (bool), created_at, updated_at
                     UNIQUE (org_id, entity_id, rule_key, period_label)
obligation_files     id, obligation_id, storage_path, file_name, mime, size, uploaded_by, created_at
obligation_comments  id, obligation_id, user_id, body, created_at
reminders            id, obligation_id, kind (t7|t3|t1|due|overdue), send_on (date), sent_at, channel
audit_log            id, org_id, actor_id, entity_type, entity_id, action, before JSONB, after JSONB, created_at

api_keys             id, org_id, name, key_hash, prefix ('dd_live_'), last_used_at, revoked_at, created_at
webhook_endpoints    id, org_id, url, secret, events[], active, created_at
webhook_deliveries   id, endpoint_id, event, payload JSONB, status_code, attempt, delivered_at
ical_tokens          id, org_id, user_id (nullable), token, created_at
ca_clients           ca_org_id, client_org_id, invited_by, accepted_at
```

### 6.1 `due_rule` format (examples)
```json
{ "type": "day_of_next_month", "day": 7 }
{ "type": "day_of_next_month", "day": 7, "exceptions": [{ "period_month": 3, "date": "04-30" }] }
{ "type": "quarter_end_offset", "quarters": { "Q1": "07-31", "Q2": "10-31", "Q3": "01-31", "Q4": "05-31" } }
{ "type": "fixed_annual", "date": "06-15" }
{ "type": "half_yearly", "dates": ["07-15", "01-15"] }
```
Write one function, `computeDueDate(rule, period) → DATE`, and **unit-test it heavily**. It's the heart of the product.

### 6.2 `applies_when` format (examples)
```json
{ "all": [{ "fact": "headcount_total", "op": ">=", "value": 20 }] }
{ "all": [{ "fact": "esi_eligible", "op": ">=", "value": 1 }, { "fact": "headcount_total", "op": ">=", "value": 10 }] }
{ "all": [{ "fact": "has_staff_in_state", "state": "KA" }] }
{ "all": [{ "fact": "has_tan", "op": "=", "value": true }] }
```
Write `isApplicable(rule, facts) → { applies, reason }`. The `reason` string is what the wizard shows.

---

## 7. Starter rule pack: Payroll & labour (MVP)

> **Every rule below must be checked against the official source before launch.** Set `verified_on` only after checking. Due dates and thresholds change by notification, and the four Labour Codes are changing several filings. Treat this table as the list of rules to research, not as final law.

| Rule key | What | Frequency | Due (to verify) | Applies when (to verify) | Source to check |
|---|---|---|---|---|---|
| `pf_ecr_monthly` | EPF contribution + ECR | Monthly | 15th of next month | PF-registered establishment (generally 20+ employees) | EPFO |
| `esi_contribution_monthly` | ESI contribution | Monthly | 15th of next month | 10+ employees and anyone under the ESI wage ceiling | ESIC |
| `tds_deposit_monthly` | TDS deposit (salary and other) | Monthly | 7th of next month; March → 30 April | Has TAN and deducts TDS | Income Tax Dept / CBDT |
| `tds_return_24q` | TDS return on salaries (24Q) | Quarterly | 31 Jul, 31 Oct, 31 Jan, 31 May | Deducts TDS on salary | Income Tax Dept / TRACES |
| `tds_return_26q` | TDS return, non-salary (26Q) | Quarterly | Same as 24Q | Deducts non-salary TDS | Income Tax Dept / TRACES |
| `form16_issue` | Issue Form 16 to employees | Annual | 15 June | Deducted TDS on salary | Income Tax Dept |
| `pt_<state>` | Professional tax payment/return (one rule per state) | Varies by state | Varies by state | Staff in that state | Each state's commercial tax / PT site |
| `lwf_<state>` | Labour welfare fund (one rule per state) | Half-yearly / annual, by state | Varies by state | Staff in that state | Each state's labour dept |
| `shops_est_renewal_<state>` | Shops & Establishment registration/renewal | Event / annual by state | Varies (some states: lifetime) | Office in that state | State labour dept |
| `posh_annual_report` | POSH annual report (to the District Officer) | Annual | Commonly by calendar year end + a state-specific window | 10+ employees | Ministry of WCD / state rules |
| `bonus_annual_return` | Payment of Bonus annual return | Annual | Check current rule | Covered under the Bonus Act / Code on Wages | Labour dept |
| `advance_tax` | Advance tax instalments | Quarterly | 15 Jun, 15 Sep, 15 Dec, 15 Mar | Company with tax liability | Income Tax Dept |

**PT states to cover first:** Maharashtra, Karnataka, Tamil Nadu, Telangana, West Bengal, Gujarat, Andhra Pradesh, Kerala, Madhya Pradesh. Those are where most tech and services teams are. Delhi and UP have no PT, so say that clearly in the app.

Later packs: GST (GSTR-1, GSTR-3B, annual returns) and ROC (AOC-4, MGT-7, DIR-3 KYC).

---

## 8. Public API + webhooks (the plug-in contract)

Auth: `Authorization: Bearer dd_live_…`. Keys are created in Settings → API keys and **stored hashed**; the full key is shown once only. Results are scoped to the key's organisation. All dates are ISO `YYYY-MM-DD` in IST. Add CORS only if you need it: Atlas calls from its server, not the browser.

```
GET  /api/v1/me
     → { org: { id, name }, entities: [{ id, legal_name }] }

GET  /api/v1/obligations?from=2026-12-01&to=2026-12-31&status=upcoming,overdue&entity_id=…
     → { data: [{ id, title, rule_key, category, state_code, period_label, due_date,
                  original_due_date, status, owner: { name, email }, url }],
         pagination: { total } }

GET  /api/v1/summary?as_of=2026-12-16
     → { due_this_week, overdue, filed_this_month, late_this_fy, compliance_score,
         next: [ …up to 5 obligations… ] }

POST /api/v1/facts                     ← Atlas pushes headcount/payroll facts
     body: { entity_id?, as_of, headcount_total, by_state: { "KA": 41, "MH": 12 },
             esi_eligible, payroll: { period: "2026-11", gross_total, tds_total } }
     → { ok: true, applicability_changed: true, added: ["esi_contribution_monthly"] }

POST /api/v1/obligations/:id/file       ← optional: mark filed from Atlas
     body: { filed_on, reference_no, amount_paid }   (proof upload stays in Duedate)
```

**Webhooks**: POST to the customer's URL with header `X-Duedate-Signature: sha256=<HMAC of body with endpoint secret>`. Retry 3 times with backoff.

| Event | When |
|---|---|
| `obligation.due_soon` | At each reminder point (T-7, T-3, T-1) |
| `obligation.overdue` | The day after the due date if not filed |
| `obligation.filed` | Marked filed or late_filed |
| `obligation.verified` | Reviewer verified |
| `obligation.extended` | A government extension moved it |
| `applicability.changed` | Facts changed which rules apply |

---

## 9. How it plugs into Atlas (work on the Atlas side)

This follows the Leadwise pattern already in Atlas (`supabase/functions/extensions/index.ts`, `src/services/extensionsService.ts`, `src/screens/ExtensionsScreen.tsx`).

1. **Registry**
   - New migration `032_duedate_extension.sql`: widen the check on `org_extensions.extension_id` to include `'duedate'` and seed the row.
   - Add `'duedate'` to `ExtensionId` and to the `EXTENSIONS` list (logo, name, "Statutory compliance calendar", `needsApiKey: true`, surface: HR Operations).
   - Better still, do the "data-driven add-on registry" from `future.md` at the same time.
2. **Connect**
   - Same flow as Leadwise: an admin pastes a `dd_live_` key, and the server function checks it with `GET /api/v1/me`, encrypts it and stores it.
   - Add a `dd_live_` prefix check alongside Leadwise's `sm_live_` one.
3. **New server actions** in the extensions function:
   - `duedate_summary` → calls `/api/v1/summary`. Allowed for super_admin, ceo, admin and hr.
   - `duedate_obligations` → calls `/api/v1/obligations` for a date range (for the calendar).
   - `duedate_push_facts` → builds facts from Atlas and POSTs `/api/v1/facts`:
     - headcount per state from `profiles.location` (needs a city → state lookup; add a `state_code` to profiles if it's cleaner);
     - payroll totals from `payroll_runs` (`gross_total`, `tax_total`, `employees_count`).
     
     Run it when a payroll run moves to `disbursed`, and nightly.
4. **Where it shows in Atlas**
   - **HR Operations**: a "Compliance this week" panel with due/overdue counts, the next 5 items, and a link into Duedate. Upsell card for admins when it isn't connected (same as `LeadwisePanel`).
   - **CEO Command Centre**: a "Compliance" risk tile (score ring + overdue count). Overdue items join the existing risks list.
   - **Payroll**: before approving a run, a soft warning such as "November PF (due 15 Dec) isn't marked filed in Duedate."
   - **Calendar**: obligations as a new event kind, "Compliance" (saffron), read-only, linking to Duedate.
   - **Notifications**: Duedate webhooks → an Atlas edge function → `notifications` for the owner, if they're an Atlas user (matched by email).
5. **Mock mode**: add demo data to `src/lib/mockExtensions.ts` so the panel works in the local demo (fictional company, Karnataka + Maharashtra staff, December items).

---

## 10. Build plan (phases with "done when")

### Phase 1: MVP (target: 3–4 weeks)
- Auth, organisations, memberships, roles, RLS.
- Entity + locations + manual headcount.
- Rule tables + **`computeDueDate` + `isApplicable` with unit tests**.
- Payroll & labour pack: PF, ESI, TDS deposit, 24Q/26Q, Form 16, and PT for Karnataka, Maharashtra and Tamil Nadu, all with `verified_on` set.
- Obligation generator (daily cron, idempotent through the unique key).
- Calendar list + month view, obligation detail, mark filed with proof upload, verify.
- Email reminders T-7/T-3/T-1/due/overdue, sent by a daily cron.
- Dashboard with counts and the compliance score.

**Done when:**
- A new company can sign up, answer the wizard, see a correct December 2026 list, assign owners, get a reminder email, mark an item filed with a PDF, and have it verified.
- `computeDueDate` tests cover month ends, the March exception for TDS, quarters crossing the year, and leap years.

### Phase 2: plug into Atlas (1–2 weeks)
- API keys (hashed), `/me`, `/obligations`, `/summary`, `/facts`.
- Webhooks with signing + retries.
- Atlas side: everything in §9.

**Done when:** connecting Duedate on Atlas's Add-ons page shows real counts on HR Ops and the CEO screen; disbursing a payroll run in Atlas pushes facts and can add ESI if it now applies.

### Phase 3: CA mode + polish (2–3 weeks)
- CA workspace, client switcher and cross-client week view.
- Government extensions screen.
- Vault search + auditor ZIP export.
- PDF reports, iCal feed, weekly digest, penalty estimator.
- More PT/LWF states, plus the "needs review" queue.

### Phase 4: later
- GST and ROC packs.
- Reading challan PDFs with AI to fill in the reference number and amount automatically.
- Hindi interface.

---

## 11. Rules for building it (give these to your AI coding tool)

- **Never hard-code a deadline in UI or business code.** Everything comes from `rules` + `computeDueDate`.
- **Store due dates as `DATE`** and do all date maths in **Asia/Kolkata**. Never use `toISOString()` for a date (it shifts the day; Atlas hit this exact bug).
- **The generator is idempotent**: running it twice must not create duplicates (unique key on org + entity + rule + period).
- **RLS on every tenant table**, with tests showing one organisation can't read another's.
- **API keys are hashed** (SHA-256) and shown once. **Webhook secrets are per endpoint.**
- **Proof files** go in a private bucket, with signed URLs that expire in 10 minutes.
- **Every rule shows its source link and verified-on date** in the UI.
- **The audit log is append-only.**
- Don't promise legal accuracy in copy. Say "Based on official sources, last checked on …".
- Match the Atlas design language and put the "by HVT" mark in the footer.

---

## 12. Open questions (decide before Phase 1)

1. Name and domain: "Duedate" is a working name.
2. Pricing: free for 1 entity? Per entity per month? Flat CA plans by number of clients?
3. Email: which sender for reminders (your domain, through which provider)?
4. Who checks rules each quarter? You, or a CA partner you trust? This is the product's credibility.
5. Which states for PT/LWF at launch? (Suggested: KA, MH, TN, then TS, WB, GJ.)
