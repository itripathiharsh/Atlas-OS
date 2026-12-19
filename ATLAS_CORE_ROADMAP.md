# Atlas OS — Prioritised Implementation Roadmap (`ATLAS_CORE_ROADMAP.md`)

**Document Type:** Phased Execution Plan  
**Baseline Audited:** Branch `redesign-india-hrms-addons` · Commit `c714a98` · `2026-12-19`  
**Rule:** Do **not** rewrite working modules unnecessarily (leave workflow DB triggers, private Storage RLS, Knowledge versioning, Task dependencies, Kesar UI kit). Fix critical bugs first, establish multi-tenant foundations, then evolve incrementally.  
**Companion Docs:** [ATLAS_CORE_PRD.md](./ATLAS_CORE_PRD.md) · [ATLAS_CORE_AUDIT.md](./ATLAS_CORE_AUDIT.md) · [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md) · [ATLAS_CORE_ARCHITECTURE.md](./ATLAS_CORE_ARCHITECTURE.md)

---

## Track Classification (Per PRD Section 25)

1. **Track A — Critical Production Bugs & Security Remediation (`P0`)** — Stop real-Supabase breakage and privilege escalation immediately.
2. **Track B — Missing Foundational Platform Capabilities (`P0/P1`)** — Multi-tenancy, Org/Entity/Branch/Dept/Designation masters, Dynamic RBAC & Scope Engine, Common Workflow Engine, Immutable Audit & Multi-Channel Outbox.
3. **Track C — Completing Incomplete Existing Modules (`P1/P2`)** — Employee PII/Lifecycle History, Attendance/Shifts/Regularisation/OT, Leave Policies/Balances/Holidays, Payroll Engine & Statutory Config, ESS & Manager Workspace, HR Docs Storage, Expenses, Calendar, Reports, Auth Recovery/MFA.
4. **Track D — New Core Capabilities (`P2/P3`)** — HR Helpdesk & Requests, Bulk Import/Export & Migration Wizard, Versioned REST API / API Keys / Webhooks, Unified Admin Configuration Hub, Adaptive Role Dashboards, DPDP/Compliance Controls.
5. **Track E — Optional Plugin Functionality (Out of Core Scope)** — Kept separate behind the data-driven plugin registry.

---

## Phase 0 — Track A: Critical Production Bug & Security Hotfixes (Week 1)

**Goal:** Make the current single-tenant codebase safe, accurate, and non-failing against a real Supabase database before adding new schema.

| Step | Bug / Ref | Work Item | Exit Criteria |
| :--- | :--- | :--- | :--- |
| 0.1 | `BUG-01`, `BUG-06` | Add `'ceo'`, `'hr'`, `'intern'` to `VALID_ROLES` in `src/services/authService.ts`; update SQL helpers (`is_admin_or_super`, `is_manager_or_above`, `is_team_lead_or_above`, `is_hr`) so `ceo` has intended read access and remove free-text department-name escalation (**BUG-05**). | All 9 roles log in accurately on real Supabase & mock; changing dept name grants zero privileges. |
| 0.2 | `BUG-07`, `BUG-16` | Extend `enforce_profile_privilege_rules()` trigger to guard `department_id`, `team_id`, `manager_id`, `lifecycle_status`, `title`, `joined_date` (admin/HR-only); strip `title`/`lifecycle_status`/`joined_date` from employee self-service; hide `account_status` control from non-admin HR drawer. | Self-update via PostgREST rejects protected HR columns with 403/exception. |
| 0.3 | `BUG-02`, `BUG-15` | Fix `ceoService.ts:195` (`scheduled_at` → `starts_at`/`date`); fix `nexus-ai/index.ts:67` (`category` → `category_id` join). | Command Centre & AI Assistant query valid columns on real Supabase. |
| 0.4 | `BUG-03` | Migration `032`: add `region` (nullable) to `holidays` and update `holidays` RLS to allow `is_hr()` or `is_admin_or_super()`. Switch `AttendanceScreen` & `TodayPulse` to read `holidays` from DB. | HR adds/deletes holidays cleanly; Calendar, Leave, Attendance share one DB source. |
| 0.5 | `BUG-08` | Fix `hrms2026Service.ts` to check and throw every Supabase `{ error }`, and surface toast/inline errors across Attendance, Payroll, Performance, Talent/Expenses/Docs screens. | Every denied/failed write shows an explicit error banner, never false success. |
| 0.6 | `BUG-09`, `BUG-10`, `BUG-11` | Add DB triggers locking employee `attendance_logs` edits (prevent tampering with past punches/hours), `expense_claims` decisions (`WITH CHECK`, no self-approval, terminal immutability + align Manager UI), and `hr_documents` updates (only `status = 'acknowledged'`). | Automated negative SQL tests prove tampering & self-approval fail. |
| 0.7 | `BUG-12`, `BUG-13` | Remove open `p_context_type IS NULL` branch in `send_notification()` (add proper `'leave_requested'` / `'hr'` / `'expense'` auth rules); revoke client `INSERT` on `audit_logs` (write via triggers/Edge Functions) and remove hardcoded `127.0.0.1`. | Non-authorized cross-user notifications and forged audit entries are rejected by Postgres. |
| 0.8 | `BUG-04` | Implement real `/forgot` (`resetPasswordForEmail`), `/reset` (`updateUser`), `/invite`, and `/setup` screens inside `AuthScreens.tsx`. | End-to-end password recovery works on real Supabase. |
| 0.9 | `BUG-14`, `BUG-17`, `BUG-18`, `BUG-19` | Fix `PeopleScreen` org chart to traverse `profiles.manager_id` (with cycle guard); fix `tasksService.ts:90` IST date parsing; fix `mockSeedIndia.ts` notification keys; remove hardcoded `@atlasorg.internal`/`@sentiosystems.io`/`Sentio Mind` bootstrap/branding; expand `.github/workflows/ci.yml` to run on all PRs/feature branches + `supabase db` migration lint. | Real hierarchy tree renders accurately; CI passes on feature branches. |

**Phase 0 Exit Gate:** Zero P0 security/auth/schema defects on a clean `supabase db reset` + real-Supabase smoke test.

---

## Phase 1 — Track B: Multi-Tenant & Core Platform Foundations (Weeks 2–5)

**Goal:** Build the reusable infrastructure required by every HRMS module and future plugin.

1. **Multi-Tenancy & Org Setup (`MTN-19.1`, `ORG-2.1`):**
   - Add `organisations`, `org_settings`, `org_memberships` tables.
   - Non-destructively add `organisation_id` + backfill + composite indexes + `NOT NULL` across every existing table.
   - Partition private Storage paths by `{organisation_id}/...`.
   - Write automated **cross-tenant isolation RLS tests** (Org A cannot read/write/download Org B rows/files).
2. **Organisation Structure Masters (`ORG-2.2` – `ORG-2.6`):**
   - Add `legal_entities`, `branches`, `job_grades`, `designations`, `salary_bands`, `positions`, `reporting_lines` (dotted/temporary).
   - Extend `departments` (`parent_id`, `branch_id`, `active`) & `teams` (`active`).
   - Build CRUD services + Admin/Organisation management UI (activating the currently dead `'org'` tab or dedicated `/organisation` admin views).
   - Enforce cycle-free `manager_id` via DB trigger.
3. **Canonical RBAC, Custom Roles & Data Visibility (`SEC-14.1` – `SEC-14.3`):**
   - Create `roles`, `permissions`, `role_permissions`, `user_role_assignments` (`scope_type`: `own` / `direct_reports` / `team` / `department` / `branch` / `entity` / `org` / `confidential`).
   - Seed the 9 predefined roles mapped to granular module permissions.
   - Replace hardcoded `accessControlService.ts` checks with `get_my_effective_permissions(org_id)` hydrated from Postgres.
   - Build Custom Role & Permission Editor in `/admin`.
4. **Common Workflow & Approval Engine (`WFL-10.1` – `WFL-10.2`):**
   - Create `workflow_definitions`, `workflow_steps_config`, `workflow_delegations`, `workflow_instances`, `workflow_step_actions`.
   - Implement atomic `start_workflow()` & `decide_step()` RPCs (no self-approval, delegation support, SLA escalation hook, immutable history).
   - Build unified **Approvals Inbox** component and workflow configuration UI.
5. **Transactional Outbox & Reliable Notifications (`NTF-12.1` – `NTF-12.3`):**
   - Create `domain_events`, `notification_templates`, `notification_deliveries`, `push_subscriptions`.
   - Add Edge Function worker for email (Resend/SES/SMTP adapter), server VAPID Web Push, and daily digests with exponential-backoff retries & server-side preference enforcement on all channels.

**Phase 1 Exit Gate:** Two separate test organisations coexist in one DB with 100% RLS isolation, custom roles, branch/entity/dept/designation CRUD, real org chart, and configurable 2-step approval workflow tested end-to-end.

---

## Phase 2 — Track C (Part 1): Core HR, Leave, Attendance & ESS (Weeks 6–9)

**Goal:** Turn core daily workforce operations into payroll-grade, policy-driven modules.

1. **Canonical Employee Master & Lifecycle History (`EMP-3.1` – `EMP-3.3`):**
   - Create `employees` (with configurable `employee_code`), `employee_personal_details`, `employee_statutory_ids` (encrypted PAN/UAN/ESIC/PF + masked read RPC + access audit), `employee_bank_accounts`, `employment_history` (immutable append-only ledger).
   - Implement lifecycle actions: confirmation, promotion, dept/branch/entity transfer, manager change, salary revision, resignation/notice, termination, retirement, rejoining (preserving identity).
   - Make onboarding/offboarding checklists **configurable templates** and visible to the affected employee.
   - Add branch/designation/status filters & server-side pagination to Directory.
2. **Shift, Break, Regularisation & Overtime Engine (`ATT-4.1` – `ATT-4.5`):**
   - Create `shifts`, `shift_assignments`, `attendance_policies`, `attendance_breaks`, `attendance_regularisations`, `overtime_rules`, `overtime_requests`.
   - Switch clock-in/out to **server timestamps** (`NOW()`); add `field` mode + optional IP/geofence verification.
   - Implement daily scheduled job detecting missing punch, late arrival, early exit, half-day, absent (reconciled with leaves & branch holidays), and OT.
   - Wire regularisation & OT requests through the Workflow Engine.
3. **Leave Policies, Ledger & Branch Holidays (`LEV-5.1` – `LEV-5.4`):**
   - Create `leave_types` (configurable: EL, SL, CL, LOP, Comp-off, Maternity, Paternity, Bereavement, custom), `leave_policies`, `leave_policy_assignments`, `leave_balance_ledger`.
   - Implement automated accrual/carry-forward/cap cron jobs, working-day calculation excluding branch holidays & configured weekly offs (+ optional sandwich rule), half-day & attachment support, HR manual balance adjustment with audit trail, atomic pending→debit→reversal ledger updates.
   - Extend `holidays` with `branch_id`, `holiday_type` (national/gazetted/regional/optional), `recurring`, CSV import, and `optional_holiday_selections`.
   - Merge duplicate `/availability` leave UI into `/leave` and add privacy-safe team leave calendar view.
4. **ESS & Manager Workspace (`ESS-7.1` – `ESS-7.3`):**
   - Enhance Employee Dashboard with announcements, pending requests, payslip card, and unified request tracker.
   - Add Manager Workspace ("My Team") showing direct/indirect team attendance, team leave calendar, pending approvals queue, and team reports.

**Phase 2 Exit Gate:** Full employee hire → shift assignment → punch → regularisation → leave policy accrual/approval → transfer/promotion history verified without hardcoded constants.

---

## Phase 3 — Track C (Part 2): Payroll, Documents, Expenses & Reports (Weeks 10–13)

**Goal:** Deliver real financial/compliance workflows and permission-controlled analytics.

1. **Configurable Payroll & Indian Statutory Engine (`PAY-6.1` – `PAY-6.5`):**
   - Create `salary_components`, `salary_structures`, `employee_salary_assignments`, `statutory_rule_versions` (effective-dated PF/EPS/ESI/state PT/TDS Old & New Regime + Form 12BB), `payroll_runs` (`legal_entity_id`, `locked_at`), `payroll_run_items`, `payslips` (`payroll_run_id` FK, immutable snapshot), `fnf_settlements`.
   - Remove hardcoded company name, `PT = 200`, and `57%` Basic split.
   - Build server-side payroll run calculator consuming attendance/LOP/OT/reimbursements/arrears, multi-step approval + locking, real PDF payslip generation, payroll register, NEFT/RTGS bank transfer export, and F&F settlement flow.
2. **HR Document Vault & Company Policies (`DOC-8.1` – `DOC-8.3`):**
   - Create `document_categories`, `employee_documents` (linked to private `files` Storage object, expiry date, version, granular visibility), `company_documents`, `document_acknowledgements` (immutable).
   - Enforce server-side MIME/size allowlist in `filesService` + Storage policies; add expiry alert cron job; build HR policy-acknowledgement compliance report.
3. **Dedicated Expense Management (`EXP-9.1`):**
   - Extract Expenses from `TalentAssetsScreen` to top-level `/expenses`.
   - Create `expense_categories` (configurable caps), link receipt uploads to private `files`, route approvals via Workflow Engine, add rejection reasons, reimbursement status/UTR, payroll payout sync, and finance CSV/Excel exports.
4. **Calendar Completion (`CAL-16.1`):**
   - Add shift calendar layer and HR milestone layers (joining, confirmation, probation review, contract expiry).
   - Verify live Google Calendar/Meet OAuth (and clean up `"Sentio Mind"` strings); add optional Microsoft Outlook adapter if prioritised.
5. **Reporting & Exports Suite (`RPT-13.1` – `RPT-13.6`):**
   - Build server-side report endpoints with date/entity/branch/dept/employee filters and `reports.*.export` permission checks (+ audit logging).
   - Deliver Employee, Attendance, Leave, Payroll, Expense, and Management Dashboard reports with CSV, `.xlsx`, and PDF exports + `report_schedules` via `pg_cron`.

**Phase 3 Exit Gate:** End-to-end monthly payroll run from attendance/LOP/OT/expenses → locked approval → PDF payslips → bank CSV → payroll register export works for a multi-branch Indian test company.

---

## Phase 4 — Track D: New Core Capabilities & Hardening (Weeks 14–17)

1. **HR Helpdesk & Service Requests (`HLP-11.1`):**
   - Create `hr_request_categories`, `hr_requests`, `hr_request_comments`, `sla_policies`; build `/requests` with SLA breach escalation and resolution history.
2. **Bulk Import / Export & Data Migration (`IMP-17.1`):**
   - Build `import_jobs` + Edge Function processor for CSV/Excel employee & holiday bulk import: field mapping, Zod validation, duplicate detection, dry-run preview, downloadable error CSV, bulk updates, and full org data portability export.
3. **Integration Framework & API v1 (`INT-18.1`):**
   - Replace `org_extensions` hardcoded check with data-driven `plugin_registry` + `org_plugins` + `plugin_secrets`.
   - Deliver versioned REST API (`/v1/*`) with OpenAPI 3.1 docs, hashed org-scoped API keys, rate limiting, `external_refs`, outbound HMAC webhooks with retry queue & delivery log UI.
4. **Unified Admin Settings Hub & Role-Based Dashboards (`ADM-15.1`, `UIR-20.1` – `UIR-20.3`):**
   - Consolidate settings across org, entities, branches, depts, designations, custom roles, policies, shifts, payroll, templates, workflows, custom fields (`custom_field_definitions`/`_values`), audit logs, and integrations.
   - Align sidebar navigation with PRD Section 20.1; adapt Dashboard for Org Admin, HR Admin, Finance, Manager, and Employee.
   - Make `tasks.project_id` nullable to support standalone HR/workflow tasks.
   - Replace remaining native `window.confirm()` calls with `AtlasDialog`.
5. **Security, MFA, SSO & Compliance Hardening (`SEC-14.4`, `NFR-22.1`):**
   - Enable Supabase Auth MFA (TOTP) enrollment/enforcement UI + optional SAML/OIDC SSO.
   - Add rate limiting, Sentry/structured error logging, DPDP consent/retention schedules & DSAR anonymisation job, backup/PITR verification runbook, and full Playwright E2E + pgTAP RLS suite in CI.

---

## Phase 5 — Track E: Optional Plugin Ecosystem (Independent / Post-Core)

Explicitly **outside** Core Atlas completion — built/maintained as independently activatable modules on top of the Phase 4 `plugin_registry` + API v1 + webhooks contracts:

- **Atlas Hiring** (extract basic ATS tab out of core `TalentAssetsScreen` into optional plugin while retaining core employee-creation handoff)
- **Hirewise** (careers site & referrals — spec: `specs/hirewise-careers-referrals.md`)
- **Pulse** (engagement surveys & eNPS — spec: `specs/pulse-surveys-enps.md`)
- **Standup** (async daily check-ins — spec: `specs/standup-async-checkins.md`)
- **Duedate** (statutory compliance calendar — spec: `specs/duedate-compliance-calendar.md`)
- **Deskly** (desks, rooms & visitors — spec: `specs/deskly-desks-rooms-visitors.md`)
- **Leadwise** & **Recap** (migrate existing `org_extensions` rows onto `org_plugins`)
- **Atlas AI** (fix `BUG-15`, isolate as toggleable plugin with PII redaction), **Atlas Flow**, **Atlas Learn**, **Atlas Insights**

---

## Definition of Core Completion Checklist (PRD Section 24)

- [ ] Set up company, multiple legal entities, and branches
- [ ] Configure departments, teams, and designations (full CRUD + real `manager_id` org chart)
- [ ] Add & manage employees with complete, masked, historically traceable profiles
- [ ] Manage full lifecycle (hire → confirm → promote/transfer → exit & F&F)
- [ ] Configure leave policies, balances, and branch/org holidays
- [ ] Track server-timestamped attendance, configurable shifts, overtime & regularisation
- [ ] Process payroll runs (versioned PF/ESI/PT/TDS, lock, PDF payslips, bank export, F&F)
- [ ] Handle expenses with receipt uploads, caps, multi-step approval & reimbursement tracking
- [ ] Manage secure private employee & company documents with expiry & acknowledgement tracking
- [ ] Handle HR helpdesk requests with SLAs & escalation
- [ ] Configure multi-level approval workflows across all 9 domain types
- [ ] Send reliable multi-channel notifications (in-app, push, email, optional SMS/WhatsApp)
- [ ] Generate permission-controlled HR, attendance, leave, payroll & management reports (CSV/Excel/PDF)
- [ ] Control predefined & custom roles, granular permissions, and data visibility
- [ ] Maintain tamper-proof server-written audit logs
- [ ] Import & export employee/operational data safely with dry-run validation
- [ ] Operate securely with verified multi-tenant isolation without requiring optional plugins


---

> **Implementation Update (`2026-12-19`, branch `feat/atlas-core-implementation`):** Phases 0–4 Core implementation completed (migrations `032`–`036`, Edge Functions `notifications-worker`, `api-v1`, `webhooks-dispatcher`, 36/36 real-PostgreSQL PGlite DB tests, 155/155 Vitest unit tests, `oxlint` 0 errors, `tsc -b && vite build` clean). See `ATLAS_CORE_IMPLEMENTATION_TRACKER.md`, `SECURITY_AND_RLS_REPORT.md`, `DEPLOYMENT_AND_ENV_GUIDE.md`, `DB_MIGRATION_AND_BACKUP_GUIDE.md`, and `PRODUCTION_READINESS_CHECKLIST.md` for exact verified vs. external-credential status.
