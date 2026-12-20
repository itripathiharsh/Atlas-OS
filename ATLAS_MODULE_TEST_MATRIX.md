# Atlas OS — Module Test Matrix

Statuses strictly follow QA rules:
- `PASS` — Real automated DB/unit/E2E tests passed against migrations `001`–`059` and live Chromium.
- `BLOCKED` — Depends on unhosted Supabase infrastructure, live external provider credentials, or dedicated domain implementation not yet built.
- `REMOVED` — Explicitly removed from product scope and confirmed absent from `plugin_registry`.
- `FAIL` — Currently failing automated checks (`0` remaining).

---

## 1. Atlas Core Platform Modules

| Module | Primary Route(s) | Migration / Service | Unit / DB Evidence | Live E2E (`1440×900` / `390×844`) | Status | Notes |
|---|---|---|---|---|---|---|
| Authentication & Session | `/login` | `001`, `authService.ts` | `auth.test.ts` (`3/3`) | Login form + Admin/Emp sign-in PASS | `PASS` | Local JWT/GoTrue shim verified; TOTP MFA UI present, hosted Supabase Auth MFA enrollment pending staging |
| My Work Dashboard | `/my-work` | `tasksService.ts`, `dateUtils.ts` | `dashboard.test.ts` (`6/6`), `tasks.test.ts` (`9/9`) | KPI + formatted dates (`BUG-QA-06` fixed) + mobile PASS (`823ms`) | `PASS` | Raw ISO `T00:00:00.000Z` fixed |
| Organisation Management | `/organisation` | `033`, `organisationService.ts` | `phase1_multitenancy_rbac_workflow.test.ts` (`11/11`) | Route sweep `744ms`, `0` errors | `PASS` | Multi-org, legal entities, branches, depts, teams, designations |
| Multi-Tenancy & Isolation | Global | `033`, `058`, `059` | `qa_comprehensive_audit.test.ts` (3-Org A/B/C) | Cross-org negative cases PASS | `PASS` | `0` tables missing RLS, `0` missing `RESTRICTIVE` tenant policy |
| RBAC & Access Control | Global + router guards | `033`, `056`, `057`, `accessControlService.ts` | `phase1`, `hr_announcements`, `qa_comprehensive_audit` | Emp blocked `/payroll-intel`, `/people-intel`, `/integrations`, `/admin` | `PASS` | Pre-mount `App.tsx` guards added (`BUG-QA-03`). Dedicated `finance` enum role split pending future phase |
| Employee Directory & Profiles | `/people` | `034`, `usersService.ts` | `phase2_hr_attendance_leave.test.ts` (`5/5`), `hr_operations` (`10/10`) | Route sweep `661ms`, `0` errors | `PASS` | Masked PII/statutory RPCs + `employee_code_counters` locked down (`058`) |
| Attendance, Shifts & Overtime | `/attendance` | `030`, `034`, `hrms2026Service.ts` | `phase2` (`5/5`), `qa_comprehensive_audit` (`2,000`-row bench) | Route sweep `811ms` + mobile PASS | `PASS` | `attendance_logs` org-scoped; biometric/GPS hardware feeds external |
| Leave, Policies, Holidays & Ledger | `/leave` | `028`, `029`, `034`, `leaveOpsService.ts` | `leave.test.ts` (`24/24`), `phase2` (`5/5`) | Route sweep `841ms` + mobile PASS | `PASS` | `enforce_leave_request_rules()` search_path pinned (`058`). `btree_gist` exclusion requires full Postgres |
| Core Payroll & Payslips | `/payroll` | `035`, `payrollEngineService.ts` | `phase3_payroll_docs_expenses.test.ts` (`3/3`), unit (`5/5`) | Route sweep `634ms` + mobile PASS | `PASS` | Multi-tenant `(organisation_id, period)` unique verified; no real bank payout |
| Expense Claims | `/expenses` | `035` | `phase3` (`3/3`), `qa_comprehensive_audit` (`affectedRows=0` self-approve block) | Route sweep `605ms` + mobile PASS | `PASS` | Self-approval blocked at RLS |
| Document Vault & Files | `/documents`, `/files` | `007`, `035`, `filesService.ts`, `urlSafety.ts` | `files_knowledge.test.ts` (`10/10`), `urlSafety.test.ts` (`3/3`) | Route sweep `649ms` / `651ms`, `0` errors | `PASS` | `openSafeExternalUrl` (`noopener,noreferrer` + protocol whitelist) applied (`BUG-QA-01`) |
| HR Requests / Helpdesk | `/requests` | `036` | `phase4_helpdesk_api_compliance.test.ts` (`5/5`) | Route sweep `611ms`, `0` errors | `PASS` | `hr_ticket_counters` RLS + REVOKE hardened (`058`) |
| Workflows & Unified Approvals | `/approvals` | `033`, `059`, `workflowService.ts` | `phase1` (`11/11`), `qa_comprehensive_audit` (42P17 sweep) | Route sweep `664ms`, `0` HTTP 400s (`BUG-QA-07` fixed!) | `PASS` | Mutual RLS recursion between `workflow_instances` & `workflow_step_actions` resolved |
| Projects, Calendar, Meetings | `/projects`, `/calendar`, `/meetings` | `007`, `projectsService.ts`, `meetingsService.ts` | `projects.test.ts` (`9/9`), `meetings.test.ts` (`1/1`) | Route sweep `927`/`808`/`862ms`, `0` app errors | `PASS` | Google Calendar/Meet sync endpoint returns local stub `503` (see External Integrations) |
| Knowledge Hub | `/knowledge` | `005`, `011` | `knowledge.test.ts` (`2/2`), `files_knowledge` (`10/10`) | E2E Test 3 (`Policies & playbooks`) PASS (`2.4s`) | `PASS` | Markdown viewer clean; zero `dangerouslySetInnerHTML` |
| Announcements & Notifications | `/announcements`, `/notifications` | `056`, `057`, `notificationsService.ts` | `hr_announcements.test.ts`, `notifications.test.ts` (`17/17`), `qa_comprehensive_audit` | E2E Test 7 + mobile PASS | `PASS` | HR broadcast & notification delivery fixed in `056`/`057`; dedupe race verified (`count = 1`) |
| Reports & Import/Export | `/reports`, `/import-export` | `035`, `036` | `phase3`, `phase4` | Route sweep `672`/`639ms`, `0` errors | `PASS` | CSV/data export functional |
| Settings, MFA & DPDP | `/settings` | `036`, `SystemScreens.tsx`, `SecurityMfaCard.tsx` | `phase4` (`5/5`) | E2E Test 5 + mobile PASS | `PASS` | Card alignment verified (`edbb4c9`) |
| Administration | `/admin` | `033`, `036`, `AdminScreen.tsx` | `phase1`, `phase4` | Route sweep `848ms`; Emp blocked | `PASS` | RBAC-gated pre-mount and server-side |

---

## 2. Central Add-on Registry & Implemented Add-ons

| Add-on ID | Name | Route | DB/Unit Evidence | Live E2E | Status | Notes |
|---|---|---|---|---|---|---|
| Registry | Central Add-on Management | `/add-ons` | `addon_registry_and_atlas_flow.test.ts` | E2E Test 6 + mobile PASS (`797ms`) | `PASS` | Local `/functions/v1/extensions` stub returns `503` (hosted Edge Function pending) |
| `atlas_echo` | Atlas Echo (+ Employee Self-Service AI) | `/assistant` | `atlas_echo_addon.test.ts` (`5/5`), `atlas_echo.test.ts` (`7/7`), `atlas_ai_security.test.ts` (`9/9`) | Widget + routes load; RBAC tool scope enforced | `PASS` | Requires live `GROQ_API_KEY` secret in hosted Edge Function |
| `employee_onboarding` | Employee Onboarding v2 + Candidate Portal | `/onboarding` | `onboarding_v2.test.ts` DB (`1/1`) & unit (`2/2`), `three_new_addons.test.ts` | Route sweep `1366ms`, `0` errors | `PASS` | Real proof preview, dynamic assets, editable probation, candidate portal |
| `payroll_expense_intel` | Payroll & Expense Intelligence v2 | `/payroll-intel` | `payroll_expense_intel_v2.test.ts` DB (`6/6`) & unit (`5/5`) | Route sweep `1504ms`; Emp blocked | `PASS` | Disabled-addon RPC guard verified in `qa_comprehensive_audit` |
| `people_intelligence` | People Intelligence | `/people-intel` | `three_new_addons.test.ts`, `cross_addon_ecosystem.test.ts` (`5/5`) | Route sweep `1580ms`; Emp blocked | `PASS` | Privacy-safe aggregate analytics |
| `document_intelligence` | Document Intelligence | `/doc-intel` | `five_new_addons.test.ts` DB (`4/4`) & unit (`4/4`) | Route sweep `1623ms`, `hasHeading: true` | `PASS` | OCR/provider adapters beyond local text/hash require external API keys |
| `performance_okrs` | Performance & OKRs | `/performance-okrs` | `five_new_addons.test.ts`, `cross_addon_ecosystem.test.ts` | Route sweep `1320ms`, `0` errors | `PASS` | Goals, OKRs, cycles, 360 anonymization (`REVOKE` verified) |
| `atlas_learn` | Learning Management (LMS) | `/lms` | `five_new_addons.test.ts`, `cross_addon_ecosystem.test.ts` | Route sweep `1296ms`, `0` errors | `PASS` | Courses, enrollments, assessments, certificates |
| `integration_hub` | Integration Hub | `/integrations` | `five_new_addons.test.ts`, `cross_addon_ecosystem.test.ts` | Route sweep `1361ms`; Emp blocked | `PASS` | Framework & logs verified; live external connectors pending credentials |

---

## 3. Config-Shell Add-ons (Unimplemented Domain Workflows)

| Add-on ID | Name | Route | Status | Honest Disclosure |
|---|---|---|---|---|
| `duedate` | Duedate | `/add-ons/duedate` | `BLOCKED` | Renders `AddonModuleScreen.tsx` entitlement/notes shell only; no dedicated domain tables or workflows |
| `hirewise` | Hirewise | `/add-ons/hirewise` | `BLOCKED` | Renders `AddonModuleScreen.tsx` entitlement/notes shell only; no dedicated ATS tables or workflows |
| `pulse` | Pulse | `/add-ons/pulse` | `BLOCKED` | Renders `AddonModuleScreen.tsx` entitlement/notes shell only; no dedicated survey tables or workflows |
| `deskly` | Deskly | `/add-ons/deskly` | `BLOCKED` | Renders `AddonModuleScreen.tsx` entitlement/notes shell only; no dedicated ticketing tables or workflows |
| `standup` | Standup | `/add-ons/standup` | `BLOCKED` | Renders `AddonModuleScreen.tsx` entitlement/notes shell only; no dedicated standup tables or workflows |

---

## 4. Removed / Consolidated Add-ons (Out of Scope)

| Add-on ID | Migration | Status | Replacement |
|---|---|---|---|
| `atlas_flow` | `041_remove_atlas_flow.sql` | `REMOVED` | Removed per explicit user directive; absent from DB & UI |
| `atlas_ai` | `053_remove_duplicate_atlas_ai.sql` | `REMOVED` | Consolidated into `atlas_echo` |
| `atlas_hiring` | `054_remove_duplicate_atlas_hiring.sql` | `REMOVED` | Consolidated into `hirewise` |
| `atlas_insights` | `055_remove_workforce_analytics.sql` | `REMOVED` | Consolidated into `people_intelligence` |

---

## 5. External & Hosted Infrastructure Dependencies

| Component | Status | Reason |
|---|---|---|
| Supabase Realtime WebSocket (`ws://.../realtime/v1/websocket`) | `BLOCKED` | Local HTTP shim does not implement Phoenix WS; requires hosted/Docker Supabase |
| Edge Function `/functions/v1/extensions` | `BLOCKED` | Local stub returns `503`; requires hosted Edge Function deployment |
| Edge Function `/functions/v1/google-integration` | `BLOCKED` | Local stub returns `503`; requires Google Cloud OAuth credentials |
| `btree_gist` exclusion constraint (`028`) | `BLOCKED` | PGlite WASM omits `btree_gist` contrib; must verify on managed Postgres 15+ |
| `pg_cron` scheduled jobs (`notifications-worker`, `webhooks-dispatcher`) | `BLOCKED` | Requires hosted Supabase / external cron scheduler |
| Live SMTP / Email / SMS / WhatsApp / Slack / Teams / Tally APIs | `BLOCKED` | External vendor credentials not present in local QA environment |
