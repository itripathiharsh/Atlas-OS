# Atlas OS — Existing Functionality & Gap Audit (`ATLAS_CORE_AUDIT.md`)

**Document Type:** Comprehensive Repository Audit & Security/Integrity Assessment  
**Repository:** `https://github.com/itripathiharsh/Atlas-OS`  
**Branch Audited:** `redesign-india-hrms-addons` · Commit `c714a98` (`2026-12-19 22:43:00 +0530`)  
**Scope:** Static audit of migrations `001`–`031`, 3 Edge Functions (`google-integration`, `extensions`, `nexus-ai`), 22 frontend services, 26+ screens, `mockSupabase.ts`/`mockSeedIndia.ts`, `tests/`, `.github/workflows/ci.yml`, and `specs/`.  
**Companion Docs:** [ATLAS_CORE_PRD.md](./ATLAS_CORE_PRD.md) · [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md) · [ATLAS_CORE_ROADMAP.md](./ATLAS_CORE_ROADMAP.md) · [ATLAS_CORE_ARCHITECTURE.md](./ATLAS_CORE_ARCHITECTURE.md)

---

## 1. Executive Summary & Production Readiness Verdict

> **Verdict: NOT production-ready as a multi-tenant Core HRMS today.**  
> Atlas OS has a polished UI (Kesar design system), solid **Work OS** foundations (projects, tasks, subtasks, dependencies, meetings, knowledge docs with version history, private files with Confidential RLS), a strong **single-step leave request/approval workflow**, and a working dev-mock demo experience. However, against a **real Supabase database** and the **Atlas Core PRD**, it suffers from **critical auth/RLS/schema bugs**, **zero multi-tenancy**, **silent error swallowing across all HRMS services**, and **missing core HR infrastructure** (org/entity/branch/designation masters, employee PII/statutory/lifecycle history, shifts/overtime/regularisation, leave policies, payroll engine, HR helpdesk, configurable workflows, email/digest delivery, reporting exports, bulk import, and REST API/webhooks).

### Audit Methodology & Verification Limits
- This is a **static code, SQL migration, RLS policy, Edge Function, and configuration audit** — no code changes were made and no dependencies were installed.
- **No live Supabase project** credentials exist in this repository; therefore runtime behavior against a real Postgres instance, Google OAuth, Groq AI, Leadwise API, `npm run build`, and `vitest`/`playwright` suites were **not executed**. Items whose runtime behavior depends on an external service or unverified live DB state are explicitly marked **`NEEDS VERIFICATION`** in [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md).
- **Mock ≠ Production:** Whenever `import.meta.env.DEV && !hasRealSupabase`, `src/lib/supabase.ts:26` silently swaps in `createMockSupabaseClient()`. The mock layer ignores Postgres RLS, triggers, missing columns (like `holidays.region` and `meetings.scheduled_at`), and foreign keys — so features that appear to work locally are broken on real Supabase.

---

## 2. Existing Repository Inventory

| Layer | What Actually Exists |
| :--- | :--- |
| **Frontend Stack** | React 19, TypeScript 6, Vite 8, TanStack Query 5, `lucide-react`, Kesar CSS tokens (`src/styles/tokens.css`, `main.css`). Deployed config: `wrangler.jsonc` (SPA static assets). |
| **Database Migrations (`001`–`031`)** | `departments`, `teams`, `profiles` (extended with `account_status`, `title`, `phone`, `work_hours`, `joined_date`, `notification_preferences`, `lifecycle_status`), `projects`, `project_members`, `project_milestones`, `tasks`, `task_checklists` (+ subtasks), `task_comments`, `task_dependencies`, `project_doubts`, `meetings` (+ `starts_at`, Google sync cols), `meeting_participants`, `decisions`, `partners`, `partner_contacts`, `knowledge_categories`, `knowledge_documents`, `knowledge_document_versions`, `files` (+ `task_id`), `announcements`, `channels`, `messages`, `calendar_events`, `leave_requests`, `holidays`, `notifications` (+ `dedupe_key`), `audit_logs`, `google_oauth_tokens`, `hr_onboarding`, `hr_onboarding_items`, `hr_offboarding`, `hr_offboarding_items`, `attendance_logs`, `leave_balances`, `payroll_runs`, `payslips`, `performance_goals`, `performance_reviews`, `kudos`, `job_openings`, `candidates`, `expense_claims`, `it_assets`, `hr_documents`, `org_extensions`, `extension_secrets`. |
| **Edge Functions (3)** | `supabase/functions/google-integration` (OAuth + Calendar/Meet sync), `supabase/functions/extensions` (Leadwise/Recap proxy + AES-256-GCM key storage), `supabase/functions/nexus-ai` (Groq LLM proxy). |
| **Storage & SW** | Private bucket `atlas-files` (`009`, `023`), Service Worker `public/sw.js` (browser notifications). |
| **Screens (`src/screens/`)** | `LandingScreen`, `AuthScreens`, `MyWorkScreen`, `TaskDetailScreen`, `ProjectsScreen`, `PeopleScreen` (Directory + Profile + Org Graph), `HROperationsScreen`, `AttendanceScreen`, `LeaveScreen`, `PayrollScreen`, `PerformanceScreen`, `TalentAssetsScreen`, `InternWorkspaceScreen`, `CEOCommandCenterScreen`, `CalendarScreen`, `MeetingsScreen`, `KnowledgeScreen`, `FilesScreen`, `CommunicationScreen`, `PartnershipsScreen`, `AvailabilityScreen`, `NotificationsScreen`, `InsightsScreen`, `AdminScreen`, `SearchScreen`, `ExtensionsScreen`, `SystemScreens` (Settings, Pending, Denied, 404, Error). |
| **Optional Add-on Specs (`specs/`)** | Markdown specs only (not implemented): `deskly-desks-rooms-visitors.md`, `duedate-compliance-calendar.md`, `hirewise-careers-referrals.md`, `pulse-surveys-enps.md`, `standup-async-checkins.md`. |
| **Tests & CI** | 15 Vitest unit test files + 1 Playwright E2E spec (`tests/e2e/e2e-critical-flows.spec.ts`); `.github/workflows/ci.yml` runs secret scan, lint, build, and `test:unit` only on `main`/`master` (does **not** run on feature branches or apply SQL migrations/RLS tests). |

---

## 3. Critical Production Bugs & Security/Integrity Findings

Every issue below was verified directly in the repository source files.

| ID | Severity | Area | File & Line | Verified Defect & Real-Supabase Impact |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | **CRITICAL** | Auth / RBAC | `src/services/authService.ts:57,68` | `VALID_ROLES` only lists `['super_admin', 'admin', 'manager', 'team_lead', 'employee', 'guest']` — **missing `'ceo'`, `'hr'`, and `'intern'`**. `normalizeProfile()` silently coerces all `ceo`, `hr`, and `intern` users to `'employee'`, locking them out of Command Centre, HR Ops, Payroll Runs, and Intern Workspace (even in mock mode!). |
| **BUG-02** | **CRITICAL** | CEO Command Centre | `src/services/ceoService.ts:195-196` | Queries `meetings` with `.gte('scheduled_at', today).order('scheduled_at', ...)`. The `meetings` table has **no `scheduled_at` column** (only `date`, `time`, `starts_at` in `001`/`013`). Fails on real Supabase. |
| **BUG-03** | **CRITICAL** | Holidays Schema & RLS | `src/services/calendarLeaveService.ts:467`, `supabase/migrations/011_calendar_leave.sql:153-159,228-231` | `holidaysService.createHoliday()` inserts a `region` column that **does not exist** in `public.holidays`. Additionally, `"Admins manage holidays"` RLS allows only `is_admin_or_super()`, blocking `hr` users even though the UI lives in `HROperationsScreen.tsx:827-880`. |
| **BUG-04** | **CRITICAL** | Auth Recovery / Invite | `src/screens/AuthScreens.tsx:38,41,324` | `App.tsx:208-219` passes `screenType` (`'forgot'`, `'reset'`, `'setup'`, `'invite'`), but `AuthScreens` ignores them and renders the plain Login form. Zero `resetPasswordForEmail`, `updateUser` password reset, setup wizard, or invite acceptance logic exists. |
| **BUG-05** | **CRITICAL** | Security / Priv. Escalation | `supabase/migrations/025_hr_people_operations.sql:46`, `src/services/accessControlService.ts:63` | `is_hr()` in Postgres grants **full HR, Payroll, Payslips, Leave Balances, HR Docs, and Onboarding/Offboarding write access** to *any* active user (even `employee` or `intern`!) whose department name matches `ILIKE '%People Operations%'`, `'%Human Resources%'`, or `'%People & Talent%'`. `accessControlService.ts` matches an even broader `/People/i` regex. |
| **BUG-06** | **CRITICAL** | Security / Role RLS Drift | `supabase/migrations/004_production_rbac_and_status.sql:38-72`, `025_hr_people_operations.sql:42`, `027_ceo_command_center.sql` | Migration `027` added `'ceo'` to `user_role` enum, **without updating** `is_admin_or_super()`, `is_manager_or_above()`, `is_team_lead_or_above()`, or `is_hr()`. On real Supabase, a `'ceo'` cannot read `audit_logs`, `payroll_runs`, `leave_requests`, `partners`, or org-wide `projects`. |
| **BUG-07** | **CRITICAL** | Security / Profile Tampering | `supabase/migrations/006_auth_hardening.sql:60-100`, `src/services/authService.ts:39-48`, `src/screens/SystemScreens.tsx:98-108` | DB trigger `enforce_profile_privilege_rules()` only guards `id`, `role`, `account_status`, and `email`. Any active employee can directly update their own `department_id`, `team_id`, `manager_id` (allowing self-assignment into `"People Operations"` → combined with **BUG-05**, instant **full Payroll/HR privilege escalation**!!), plus `lifecycle_status`, `title`, and `joined_date`. Frontend Settings also exposes `title`, `work_hours`, `joined_date` to self-edit. |
| **BUG-08** | **CRITICAL** | Data Integrity / Silent Errors | `src/services/hrms2026Service.ts:160-383` | Almost **every** read and write (`clockIn`, `clockOut`, `switchWorkMode`, `createPerformanceGoal`, `updateGoalProgress`, `sendKudos`, `moveCandidateStage`, `submitExpense`, `decideExpense`, `assignAsset`, `acknowledgeHRDocument`) discards Supabase `{ error }` (only `disbursePayrollRun` checks it). Failed/unauthorized mutations silently appear successful in the UI. |
| **BUG-09** | **HIGH** | Security / Attendance Tampering | `supabase/migrations/030_hrms_core_suite.sql:178` | `attendance_own_update` lets employees `UPDATE` **any column** on their own `attendance_logs` row — allowing arbitrary alteration of `clock_in`, `clock_out`, `hours_worked`, `work_date`, and `status` with zero audit trail. |
| **BUG-10** | **HIGH** | Security / Expense Workflow | `supabase/migrations/030_hrms_core_suite.sql:207`, `src/screens/TalentAssetsScreen.tsx:66,273` | `expenses_decide` RLS has no `WITH CHECK` clause and **no trigger** preventing managers/HR from approving their own expense claim or flipping an already-decided claim. Meanwhile, the UI hides Approve/Reject from managers even though RLS grants them access. |
| **BUG-11** | **HIGH** | Security / HR Docs Tampering | `supabase/migrations/030_hrms_core_suite.sql:215` | `hrdocs_ack` lets employees `UPDATE` **any column** on their own `hr_documents` row (e.g. changing `title`, `mandatory`, `category`, or reassigning `user_id`), not just `status = 'acknowledged'`. |
| **BUG-12** | **HIGH** | Security / Notification Spam | `supabase/migrations/016_notification_delivery.sql:197`, `021_mention_preference_enforcement.sql:134`, `src/services/calendarLeaveService.ts:331` | `send_notification()` includes `ELSIF p_context_type IS NULL OR p_context_type = '' THEN NULL;` — **any active user can send arbitrary spam notifications to any other active user**. `leave_requested` notifications rely on this unguarded path. |
| **BUG-13** | **HIGH** | Security / Audit Forgery | `supabase/migrations/006_auth_hardening.sql:145-147`, `src/services/auditService.ts:36` | Any authenticated user can `INSERT` fabricated `audit_logs` rows (including `actor_id = NULL` or fake actions like `PAYROLL_DISBURSED`), and client inserts hardcode `ip_address: '127.0.0.1'`. |
| **BUG-14** | **HIGH** | Broken Org Chart | `src/screens/PeopleScreen.tsx:629-737` | `VisualOrgTreeCanvas` **completely ignores `profiles.manager_id`**. It buckets members into 5 role tiers and connects lines to the nearest parent node horizontally. |
| **BUG-15** | **HIGH** | Broken AI Edge Function | `supabase/functions/nexus-ai/index.ts:67` | Queries `knowledge_documents.select('code, title, category, version')`, but `knowledge_documents` has `category_id` (no `category` column in `001_initial_schema.sql`). |
| **BUG-16** | **HIGH** | UI ↔ RLS Mismatch | `src/screens/HROperationsScreen.tsx:1126-1131`, `006_auth_hardening.sql:41,60-66` | HR Ops Edit Drawer allows changing `account_status`, but the DB trigger rejects `account_status` changes from anyone except `admin`/`super_admin`. |
| **BUG-17** | **MEDIUM** | Hardcoded / Mock Drift | Multiple files | `PayrollScreen.tsx:449` hardcodes `"Atlas Technologies Pvt. Ltd. · Indiranagar, Bengaluru 560038"`; lines `14,18` hardcode `PROFESSIONAL_TAX = 200` and `57%` Basic split; line `233` references non-existent bank details in Settings. `AttendanceScreen.tsx:10` & `TodayPulse.tsx` read static `INDIAN_HOLIDAYS` instead of `holidays` table. `tasksService.ts:90` uses `toISOString().split('T')[0]` (UTC shift risk). `PerformanceScreen.tsx` hardcodes `Q4 2026`/`H2 2026`. `mockSeedIndia.ts:375` uses `message`/`link` instead of `subtitle`/`link_url` on `notifications`. `AdminScreen.tsx:33` has unused `'org'` tab state. `030_hrms_core_suite.sql:194` grants `reviewer_id` `FOR ALL` on `performance_reviews` (incl. delete). `payslips` lacks `payroll_run_id` FK and `disbursePayrollRun` writes zero audit logs. `hr_onboarding` RLS (`025:117-139`) blocks employees from reading their own onboarding checklist. |
| **BUG-18** | **MEDIUM** | Legacy Branding & Bootstrap | `004_production_rbac_and_status.sql:25,82-88`, `010_discussions.sql:97`, `supabase/functions/google-integration/index.ts:150`, `GoogleConnectionControl.tsx:60` | Hardcoded legacy emails (`alex.vance@atlasorg.internal`, `marcus.brody@atlasorg.internal`) auto-promoted to `super_admin`/`admin` on signup; auto-activation for `@atlasorg.internal`/`@sentiosystems.io`; seeded `product-sentio` channel; `"Sentio Mind"` strings in Google Calendar integration. |
| **BUG-19** | **MEDIUM** | CI / Branch Protection | `.github/workflows/ci.yml:3-7` | CI triggers only on `main`/`master` — feature branches (including `redesign-india-hrms-addons`) are untested by CI, and CI does not test Postgres migrations or RLS policies. |
| **BUG-20** | **HIGH** | Clean-DB Migration Failure | `supabase/migrations/003_seed_data.sql` | Non-hex UUID prefix `t1111111-...`..`t4444444-...` caused PostgreSQL to abort clean-database migrations with `invalid input syntax for type uuid`. Discovered via PGlite real-Postgres test harness. |
| **BUG-21** | **HIGH** | Clean-DB Migration Ordering | `supabase/migrations/007_authz_hardening.sql` | Referenced `public.project_doubts` before `008_schema_contract_fix.sql` creates it, failing clean-database bootstrap. Fixed by guarding `project_doubts` policy block with `IF EXISTS (SELECT 1 FROM pg_tables ...)`. |

---

## 4. Module-by-Module Audit (All 20 PRD Areas)

### 4.1 Organisation Management (`ORG`)
- **Frontend screens:** `PeopleScreen.tsx` (`/organisation`, `/people`), `AdminScreen.tsx` (`/admin` — `'org'` tab type declared on line 33 but unrendered), `SystemScreens.tsx` (`/settings` — user-level location/timezone only).
- **Backend services/APIs:** `usersService.ts` (`getDepartments`, `getTeams` — **read-only**, zero create/update/delete methods).
- **DB tables / migrations:** `departments`, `teams` (`001_initial_schema.sql`), `profiles.manager_id`, `profiles.location`, `profiles.timezone`. **Missing:** `organisations`, `org_settings`, `legal_entities`, `branches`, `job_grades`, `designations`, `salary_bands`, `positions`, `reporting_lines`.
- **RLS & authz:** `departments`/`teams` readable by `is_active_user()`, writable by `is_admin_or_super()` (`004`). Not tenant-scoped.
- **Real Supabase vs Mock:** Department/team reads work on real Supabase. Org Graph (**BUG-14**) renders fake role-bucket edges on both mock and real DB.
- **Missing UI/logic/validations:** Zero Org Setup screen; zero Legal Entities; zero Branches; zero CRUD for Departments/Teams; zero Designation master/grades/bands; zero parent-child department hierarchy; zero cycle validation on `manager_id`; zero position/vacancy tracking.
- **Dependencies:** Multi-tenancy (`MTN`) must precede Org/Entity/Branch/Dept CRUD so every table carries `organisation_id`.
- **Acceptance criteria:** Admin creates org, 2 legal entities, 3 branches, nested departments, designations/grades, assigns employees, and `/organisation` renders the true `manager_id` tree (cycle-checked).
- **Risks:** Free-text `location` and `title` prevent consistent branch/designation reporting, PT state rules, and scoped RBAC.

### 4.2 Employee Management (`EMP`)
- **Frontend screens:** `PeopleScreen.tsx` (`/people`, `/person/:id`), `HROperationsScreen.tsx` (`/people/hr` People/Onboarding/Offboarding tabs + Edit Drawer), `AdminScreen.tsx` (`/admin`).
- **Backend services/APIs:** `usersService.ts`, `hrService.ts` (`getHREmployees`, `updateEmployeeProfileHR`, onboarding/offboarding CRUD).
- **DB tables / migrations:** `profiles` (`001`, `004`, `008`, `025`), `hr_onboarding` + `_items`, `hr_offboarding` + `_items` (`025`). **Missing:** `employees` (canonical HR record separate from auth profile), `employee_personal_details` (DOB, gender, address, emergency contacts), `employee_statutory_ids` (PAN, UAN, ESIC, PF), `employee_bank_accounts`, `employment_history`, `employee_code` sequence.
- **RLS & authz:** `profiles` SELECT is org-wide (`is_active_user()`). Critical vulnerabilities: **BUG-05**, **BUG-07**, **BUG-16**. `hr_onboarding`/`hr_offboarding` only readable by `is_hr()` (employees can't see their own onboarding tasks).
- **Real Supabase vs Mock:** Directory, Profile view, Onboarding/Offboarding tables exist in migrations `001`–`025`. Onboarding/offboarding checklist items are hardcoded in `hrService.ts:106-124`.
- **Missing UI/logic/validations:** No DOB/gender/address/emergency contacts, no Employee ID, no employment type/probation/confirmation, no bank/tax/PAN/UAN/ESIC fields or masking, no bulk import/export, no promotion/transfer/salary-revision/rejoin history, no resignation self-service or F&F handoff. `PeopleScreen` directory lacks branch/designation/status filters.
- **Dependencies:** `ORG` (entities/branches/designations), `SEC` (sensitive field RLS/masking), `WFL` (approvals for transfers/resignations).
- **Acceptance criteria:** Every employee has one canonical record with masked encrypted statutory/bank fields, immutable history on every change, and complete lifecycle from onboarding to exit + F&F handoff.
- **Risks:** Unprotected self-editable `department_id` (**BUG-07** + **BUG-05**) enables privilege escalation to full HR/Payroll. Exposing future PII columns on `profiles` would leak them to all active users via current SELECT policy.

### 4.3 Attendance Management (`ATT`)
- **Frontend screens:** `AttendanceScreen.tsx` (`/attendance`), `TodayPulse.tsx` widget on `/my-work`.
- **Backend services/APIs:** `hrms2026Service.ts` (`getAttendanceLogs`, `clockIn`, `clockOut`, `switchWorkMode`).
- **DB tables / migrations:** `attendance_logs` (`030_hrms_core_suite.sql`). **Missing:** `shifts`, `shift_assignments`, `attendance_policies`, `attendance_breaks`, `attendance_regularisations`, `overtime_rules`, `overtime_requests`.
- **RLS & authz:** `attendance_logs` SELECT is org-wide (`is_active_user()`). `attendance_own_update` (**BUG-09**) allows full row tampering by employee.
- **Real Supabase vs Mock:** Table migrated in `030`, Realtime enabled. However **BUG-08** swallows all errors silently, and `AttendanceScreen.tsx:10` reads static `INDIAN_HOLIDAYS` instead of `holidays`.
- **Missing UI/logic/validations:** No break tracking, no early-departure/missing-punch/half-day/absent detection, no field mode/geofence/IP/GPS/biometric hooks, no attendance regularisation workflow, no configurable shifts (hardcoded `09:30`, `9h`, `30m`), no overtime rules/approvals/payroll sync, no HR attendance correction UI, no attendance reports/exports. `clockIn`/`clockOut` use browser `new Date()` instead of server timestamp!
- **Dependencies:** `ORG` (branch rules/timezones), `LEV` (holidays & leave reconciliation), `WFL` (regularisation & OT approvals), `PAY` (LOP & OT feed).
- **Acceptance criteria:** Server-timestamped punches, immutable raw punches, assigned shifts driving late/early/absent/OT calculation, regularisation via Workflow Engine, DB-backed holidays.
- **Risks:** Client clock spoofing + unrestricted employee UPDATE (**BUG-09**) make current logs unsuitable for payroll calculation.

### 4.4 Leave Management (`LEV`)
- **Frontend screens:** `LeaveScreen.tsx` (`/leave`), `HROperationsScreen.tsx` (`/people/hr` Leave & Calendar tabs), `AvailabilityScreen.tsx` (`/availability` — duplicates leave apply/approve!), `CalendarScreen.tsx` (`/calendar`).
- **Backend services/APIs:** `calendarLeaveService.ts`, `hrService.ts`, `hrms2026Service.ts` (`getLeaveBalances`).
- **DB tables / migrations:** `leave_requests` (`011`, `025`, `028`, `029`), `holidays` (`011`), `leave_balances` (`030`). **Missing:** `leave_types`, `leave_policies`, `leave_policy_assignments`, `leave_balance_ledger`, `optional_holiday_selections`.
- **RLS & authz:** `leave_requests` has the **strongest DB enforcement in the repo**: overlap exclusion (`028`), terminal decision immutability + anti-self-approval (`029`), realtime (`028`). Gaps: **BUG-03** (`holidays.region` missing + HR blocked from mutating `holidays`), **BUG-05** (`is_hr()`), **BUG-06** (`ceo` excluded).
- **Real Supabase vs Mock:** Leave apply/cancel/approve/reject work end-to-end on real Supabase (subject to **BUG-01** for `hr`/`ceo` login!). Holiday creation fails on real Supabase (**BUG-03**). `leave_balances` falls back to hardcoded defaults (`22/12/8/10`) when unseeded.
- **Missing UI/logic/validations:** No leave policies/accrual/carry-forward/encashment/probation/negative-balance rules; no custom leave types (maternity/paternity/bereavement/comp-off); no half-day leave or supporting attachments; no HR balance adjustment UI or automated ledger deduction on approval; `total_days` stores calendar days while UI previews Mon–Fri working days (and never excludes org holidays); no branch/regional/optional/recurring holidays or CSV import; no team leave calendar privacy view (non-managers only see own leave in `CalendarScreen.tsx:85`); duplicate leave UI between `/leave` and `/availability`.
- **Dependencies:** `ORG` (branches/entities), `WFL` (multi-level approval), `PAY` (LOP & encashment), `NTF` (authorized `leave_requested` context).
- **Acceptance criteria:** Policy-driven accrual & working-day calculation (excluding branch holidays & weekly offs), atomic ledger debit on approval/reversal on cancel, fixed `holidays` schema + RLS, single unified Leave UX.
- **Risks:** Unreconciled `leave_balances.used_days` vs `leave_requests` (trigger does not debit `leave_balances` on approval!).

### 4.5 Payroll Management (`PAY`)
- **Frontend screens:** `PayrollScreen.tsx` (`/payroll`).
- **Backend services/APIs:** `hrms2026Service.ts` (`getPayrollRuns`, `getMyPayslips`, `disbursePayrollRun`).
- **DB tables / migrations:** `payroll_runs`, `payslips` (`030_hrms_core_suite.sql`). **Missing:** `salary_components`, `salary_structures`, `employee_salary_assignments`, `statutory_rule_versions`, `payroll_run_items`, `tax_declarations`, `fnf_settlements`, `bank_accounts`.
- **RLS & authz:** `payroll_runs` is `is_hr()` only (blocks `ceo` per **BUG-06**, over-exposes via **BUG-05**). `payslips` strictly own or `is_hr()`. No anti-self-approval or payroll lock trigger on `payroll_runs`.
- **Real Supabase vs Mock:** Tables migrated in `030`, but **no UI or service exists to create a payroll run or generate payslips**, so a real Supabase deployment will always show empty runs/payslips unless populated manually via SQL!
- **Missing UI/logic/validations:** Everything beyond viewing payslips & clicking "Approve & pay": no salary structure builder, no server-side payroll calculation engine, no attendance/LOP/OT/arrears integration, no payroll locking/review/multi-step approval, no `payroll_run_id` FK on `payslips` (updates by `period` string!), no real PDF generation (`window.print()` only), no payroll register or bank transfer export, no F&F settlement, no configurable PF/ESI/PT/TDS rules (**BUG-17** hardcodes `PT = 200`, `57%` basic, and company name/address), no audit log on disbursement, no bank details form despite UI link.
- **Dependencies:** `ORG` (legal entities), `EMP` (bank/statutory/salary), `ATT`/`LEV` (LOP, OT), `EXP` (reimbursements), `WFL` (finance/HR approval).
- **Acceptance criteria:** Legal-entity payroll run computed server-side from versioned statutory rules + verified attendance/LOP/OT, multi-step locked approval, immutable PDF payslips, payroll register + NEFT CSV export, F&F calculation, full audit trail.
- **Risks:** Financial/compliance risk if hardcoded `PT = 200` or `57%` split is ever shown as real statutory payroll.

### 4.6 Employee Self-Service (`ESS`)
- **Frontend screens:** `MyWorkScreen.tsx` (`/my-work` + `TodayPulse.tsx`), `SystemScreens.tsx` (`/settings`), `LeaveScreen.tsx`, `AttendanceScreen.tsx`, `PayrollScreen.tsx`, `TalentAssetsScreen.tsx`.
- **Backend services/APIs:** Spread across `tasksService`, `hrms2026Service`, `calendarLeaveService`, `notificationsService`, `authService`.
- **DB tables / migrations:** Reuses core tables (no dedicated ESS tables needed).
- **RLS & authz:** Subject to **BUG-07** (over-broad self-editable fields), **BUG-09**, **BUG-11**, and **BUG-01**.
- **Real Supabase vs Mock:** `MyWorkScreen` + `Leave` + `Settings` work on real Supabase; `Payslips`/`HR Docs`/`Expenses` depend on **BUG-08** error handling & seed data.
- **Missing UI/logic/validations:** No unified Employee Dashboard summarizing pending requests + announcements + attendance + leave + payslips; no attendance regularisation request; no HR request/ticket desk; no **Manager Workspace** (team attendance history, team leave calendar, unified pending approvals inbox across leave/expenses/regularisation/OT, direct-report management).
- **Dependencies:** `HLP`, `ATT`, `WFL`, `DOC`, `ORG` (`manager_id` hierarchy).
- **Acceptance criteria:** Employee completes all self-service actions from one coherent experience; Manager sees direct/indirect team attendance, leave calendar, and a unified approval queue.

### 4.7 Document Management (`DOC`)
- **Frontend screens:** `FilesScreen.tsx` (`/files`, `/file/:id`), `KnowledgeScreen.tsx` (`/knowledge`, `/document/:id`), `TalentAssetsScreen.tsx` (`/talent` → IT Assets & HR Docs).
- **Backend services/APIs:** `filesService.ts` (real private Storage upload/signed URL/delete), `knowledgeService.ts` (docs + version history), `hrms2026Service.ts` (`getHRDocuments`, `acknowledgeHRDocument`).
- **DB tables / migrations:** `files` (`001`, `022`), `storage.objects` (`009`, `023`), `knowledge_documents` + `knowledge_document_versions` (`001`, `018`), `hr_documents` (`030`).
- **RLS & authz:** `files` and `storage.objects` have solid Confidential RLS (`022`/`023`). `hr_documents` has **BUG-11** (unrestricted employee UPDATE). `knowledge_documents` SELECT is org-wide; no category-level confidentiality.
- **Real Supabase vs Mock:** File Hub (`/files`) and Knowledge Hub (`/knowledge` with real versioning!) work well on real Supabase. Note `filesService.ts:20` defines `ALLOWED_MIME_PREFIXES` **but never enforces it!** `hr_documents` has no backing Storage file at all.
- **Missing UI/logic/validations:** `hr_documents` lacks `storage_path`/`file_id`, upload UI, download action, categories master, expiry dates & expiry notifications, version history, HR-vs-employee granular permissions, and e-signature hook. No policy-acknowledgement compliance report ("who has/hasn't signed POSH").
- **Dependencies:** `SEC` (tenant-partitioned Storage paths), `NTF` (expiry reminders), `WFL` (document approvals).
- **Acceptance criteria:** Every employee & company document backs onto private Storage, enforces MIME/size limits, supports categories/expiry/versions/acknowledgement tracking with immutable timestamps.

### 4.8 Expense Management (`EXP`)
- **Frontend screens:** `TalentAssetsScreen.tsx` (`/talent` → Benefits & Expenses tab — buried inside Hiring & Assets).
- **Backend services/APIs:** `hrms2026Service.ts` (`getExpenses`, `submitExpense`, `decideExpense`).
- **DB tables / migrations:** `expense_claims` (`030_hrms_core_suite.sql`).
- **RLS & authz:** **BUG-10** (no `WITH CHECK`, no self-approval block, allows re-decision; UI hides actions from managers despite RLS).
- **Real Supabase vs Mock:** Table migrated in `030`, but **BUG-08** swallows errors silently.
- **Missing UI/logic/validations:** No receipt file upload (only fake random string `REC-xxxx`), no configurable expense categories or limits, no multi-step approval workflow, no rejection reason capture, no reimbursement payout status / payroll integration, no dept-wise expense report or finance CSV export. Learning budget (`₹50,000`) hardcoded in `TalentAssetsScreen.tsx:29`.
- **Dependencies:** `DOC`/`files` (receipt storage), `WFL` (approval routing), `PAY` (reimbursement settlement), `RPT` (dept reports & exports).
- **Acceptance criteria:** Dedicated Expenses screen with receipt upload, policy caps, anti-self-approval multi-level workflow, rejection reasons, reimbursement tracking, and finance CSV/Excel export.

### 4.9 Workflow & Approval Engine (`WFL`)
- **Frontend screens:** Distributed hardcoded approve/reject buttons in `HROperationsScreen`, `AvailabilityScreen`, `AdminScreen`, `PayrollScreen`, `TalentAssetsScreen`. Task views: `MyWorkScreen.tsx`, `ProjectsScreen.tsx`, `TaskDetailScreen.tsx`.
- **Backend services/APIs:** `tasksService.ts` (mature), individual domain services for single-step approvals.
- **DB tables / migrations:** `tasks`, `task_checklists`, `task_dependencies`, `task_comments` (`001`, `019`). **Missing:** `workflow_definitions`, `workflow_steps_config`, `workflow_delegations`, `workflow_instances`, `workflow_step_actions`.
- **RLS & authz:** Tasks & dependencies properly scoped (`007`, `019`). No unified approval engine.
- **Real Supabase vs Mock:** Project-linked Task Management is **strong and real-Supabase ready** (except UTC date split in `tasksService.ts:90`). Configurable approval workflows **do not exist**.
- **Missing UI/logic/validations:** Zero workflow builder, zero multi-level/conditional/delegated/escalation routing, zero unified Approvals Inbox, zero workflow coverage for profile changes, salary revisions, transfers, docs, regularisation, or HR requests. `tasks.project_id` is `NOT NULL` (`001:167`), preventing standalone HR/workflow tasks.
- **Dependencies:** `ORG` (hierarchy/dept heads), `SEC` (roles/scopes), `NTF` (approval events).
- **Acceptance criteria:** All 9 PRD workflow types execute on one configurable DB-backed engine with multi-step routing, delegation, escalation, rejection/resubmit, and immutable history.

### 4.10 HR Helpdesk & Employee Requests (`HLP`)
- **Status:** **COMPLETELY MISSING** across frontend screens, services, and DB migrations.
- **Dependencies:** `WFL`, `NTF`, `DOC` (generated letters/certificates), `ORG`.
- **Acceptance criteria:** Dedicated `/requests` module with configurable categories, priority/SLAs, owner assignment, employee↔HR comment/attachment thread, escalation, and resolution history.

### 4.11 Notification & Communication System (`NTF`)
- **Frontend screens:** `NotificationsScreen.tsx` (`/notifications`), `SystemScreens.tsx` (`/settings` preferences), `CommunicationScreen.tsx` (`/announcements`, `/discussions`).
- **Backend services/APIs:** `notificationsService.ts`, `webPushService.ts` + `public/sw.js`, `announcementsService.ts`, `channelsMessagesService.ts`.
- **DB tables / migrations:** `notifications` (`001`, `016`, `017`, `021`), `announcements`, `channels`, `messages` (`010`, `024`). **Missing:** `notification_templates`, `notification_deliveries`, `push_subscriptions` (server Web Push), `org_notification_settings`.
- **RLS & authz:** Own-row read/update/delete; direct INSERT revoked (`016`). **Critical gap:** **BUG-12** open generic bypass in `send_notification()`.
- **Real Supabase vs Mock:** In-app realtime inbox works on real Supabase. Browser notifications only fire while the tab is open (no server VAPID Web Push sender). `mockSeedIndia.ts:375` has mismatched keys (`message`/`link`).
- **Missing UI/logic/validations:** Zero transactional **email**, **daily digest**, **SMS**, or **WhatsApp** delivery backends (`email_alerts`/`daily_digest` toggles in Settings do nothing); zero delivery tracking/retry queue/dead-letter handling; zero editable templates; zero org-level notification settings; missing events for attendance irregularities, payroll, payslip publication, doc expiry, joining/exit.
- **Dependencies:** Transactional outbox (`domain_events`) + background worker / Edge Function + email provider credentials.
- **Acceptance criteria:** Closed generic bypass in `send_notification()`, every channel respects server-side preferences, email & push delivery logged with retries, templates editable in Admin.

### 4.12 Reporting & Analytics (`RPT`)
- **Frontend screens:** `InsightsScreen.tsx` (`/insights` — 1 CSV export + `window.print()`), `CEOCommandCenterScreen.tsx` (`/executive` — broken on real DB per **BUG-02**), `HROperationsScreen.tsx` (overview KPIs only).
- **Backend services/APIs:** Client-side aggregation inside `InsightsScreen`, `ceoService.ts`, `hrService.ts`.
- **DB tables / migrations:** None (`report_schedules` missing).
- **RLS & authz:** `Insights` gated to `super_admin`/`ceo`/`admin`/`manager` (`ROUTE_ROLES`); **BUG-06** blocks `ceo` on real Supabase.
- **Missing UI/logic/validations:** Zero dedicated Employee/Attendance/Leave/Payroll reports; zero date/branch/entity/employee filters; zero `.xlsx` or real PDF exports; zero scheduled reports; zero export permission checks or export audit logs. `InsightsScreen` computes metrics in browser over fetched arrays (won't scale past small orgs).
- **Dependencies:** `ORG`, `EMP`, `ATT`, `LEV`, `PAY`, `EXP`, `SEC` (`reports.*.export`).
- **Acceptance criteria:** Permission-scoped, filterable reports across Employee, Attendance, Leave, Payroll, and Management Dashboard with CSV/Excel/PDF exports, export audit logging, and scheduled delivery.

### 4.13 Access Control & Security (`SEC`)
- **Frontend screens:** `AdminScreen.tsx` (`/admin` — Users & Approvals, Read-only Roles Matrix, Audit Log), `AuthScreens.tsx`, `SystemScreens.tsx`.
- **Backend services/APIs:** `accessControlService.ts`, `authService.ts`, `AuthContext.tsx`, `usersService.ts`, `auditService.ts`.
- **DB tables / migrations:** `002`, `004`, `005`, `006`, `007`, `015`, `022`, `023`, `025`, `026`, `027`, `030`, `031`. **Missing:** `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `retention_policies`.
- **Strengths:** Real Supabase Auth session validation (no localStorage role trust), RLS on every table, private Storage bucket, `extension_secrets`/`google_oauth_tokens` zero-policy deny-all tables with AES-256-GCM encryption, `check-secrets.js` scanner, good prompt-injection framing in `nexus-ai`.
- **Critical gaps:** **BUG-01**, **BUG-04**, **BUG-05**, **BUG-06**, **BUG-07**, **BUG-10**, **BUG-11**, **BUG-12**, **BUG-13**, **BUG-18**. No custom roles, no module/branch/dept/entity dynamic scoping, no MFA/TOTP, no SSO (SAML/OIDC), no API rate limiting, no backup/retention controls, no export permissions, no `organisation_id` isolation.

### 4.14 Administration & System Settings (`ADM`)
- **Frontend screens:** `AdminScreen.tsx` (`/admin` — only 3 active tabs: People & sign-ups, Read-only Roles matrix, Audit log), `ExtensionsScreen.tsx` (`/add-ons`).
- **Missing:** Unified configuration UI for org settings, entities, branches, departments, designations, custom roles/permissions, leave/attendance policies, shifts, payroll/statutory config, notification templates/settings, approval workflows, document/expense categories, custom fields, import/export, and integrations.

### 4.15 Calendar & Scheduling (`CAL`)
- **Frontend screens:** `CalendarScreen.tsx` (`/calendar` — Day/Week/Month/Year/Agenda, IST date-shift fixed), `MeetingsScreen.tsx` (`/meetings` + Google Meet sync).
- **Backend services/APIs:** `calendarLeaveService.ts`, `meetingsService.ts`, `googleIntegrationService.ts`, `supabase/functions/google-integration`.
- **DB tables / migrations:** `calendar_events`, `holidays`, `leave_requests`, `meetings`, `meeting_participants`, `google_oauth_tokens`.
- **Gaps:** No shift calendar; no HR lifecycle event layers (joining, confirmation, probation review, contract expiry); no team-safe approved leave feed for non-managers; no Microsoft Outlook integration; **BUG-03** (`holidays.region`); **BUG-18** (`Sentio Mind` branding). Google OAuth flow **NEEDS VERIFICATION** against live Google Cloud creds.

### 4.16 Import, Export & Data Migration (`IMP`)
- **Status:** **Mostly MISSING.** Only ad-hoc client-side CSV exports exist (`InsightsScreen.tsx:156`, `PayrollScreen.tsx:123`). Zero bulk import (CSV/Excel), field mapping, duplicate detection, dry-run preview, error reports, import history, bulk updates, or full org data backup/export.

### 4.17 Integration Framework (`INT`)
- **Existing:** Bespoke `extensions` Edge Function (Leadwise API proxy + Recap link-out, AES-256-GCM secrets in `extension_secrets`), bespoke `google-integration` Edge Function, `nexus-ai` Edge Function (broken query **BUG-15**).
- **Missing:** Public versioned REST API (`/v1`), OpenAPI docs, org-scoped API keys, generic outbound webhooks + HMAC signing + delivery logs + retry queue, `external_refs` mapping, plugin registry (currently hardcoded `CHECK (extension_id IN ('leadwise', 'recap'))` in `031_extensions.sql:15`).

### 4.18 Multi-Tenancy & Configurability (`MTN`)
- **Status:** **COMPLETELY MISSING (0%).** Zero `organisation_id` / `tenant_id` columns anywhere in migrations `001`–`031`. Currently 1 customer = 1 Supabase project.

### 4.19 Core User Interface & Role-Based Dashboards (`UIR`)
- **Strengths:** Clean Kesar design kit, dark/light/system theme, responsive mobile drawer, command palette (`⌘K`), skip-link, `AtlasDialog`, empty/loading skeletons, code-split lazy routes, landing page.
- **Gaps:** Navigation differs from PRD target (no top-level Expenses, Documents, Requests, Reports screens; HR Ops/Attendance/Leave/Payroll/Performance/Hiring mixed); `MyWorkScreen` is employee-focused and doesn't adapt for HR/Finance/Org Admin (they must jump to separate routes); duplicate leave screens (`/leave` and `/availability`); silent mutation failures due to **BUG-08**; inconsistent native `window.confirm()` vs `AtlasDialog`.

### 4.20 Optional Plugins & Non-Functional (`PLG` / `NFR`)
- **Plugins:** `Leadwise` (wired via `extensions` Edge Function — **NEEDS VERIFICATION** live) and `Recap` (link-out only). 5 more plugins have specs in `specs/` (`Hirewise`, `Pulse`, `Standup`, `Duedate`, `Deskly`). `Atlas Hiring` (basic ATS tab) and `Atlas AI` (`nexus-ai` drawer) currently sit inside core screens rather than clean toggleable plugins; `Atlas Flow`, `Atlas Learn`, `Atlas Insights` not built.
- **NFRs:** Good foundation (code splitting, React Query, `check-secrets`, Vitest/Playwright scaffolding). **Gaps:** CI skips feature branches & DB/RLS tests (**BUG-19**), no pagination on major queries (`getAllUsers`, `getHREmployees`, `getAttendanceLogs`, `getTasks`, `getAuditLogs`), no background job queue beyond optional `pg_cron` for overdue tasks, no error telemetry/monitoring, no DPDP consent/retention engine, and no verified backup/PITR runbook.
