# Atlas OS — Core Product Requirements Document (`ATLAS_CORE_PRD.md`)

**Document Type:** Product Requirements Document (PRD)  
**Product:** Atlas OS  
**Category:** Human Resource Management System (HRMS)  
**Approach:** Modular, Multi-tenant, Configurable, API-first  
**Primary Market:** Global, with India-first functionality  
**Baseline Audited:** Branch `redesign-india-hrms-addons` · Commit `c714a98` · `2026-12-19`  
**Companion Docs:** [ATLAS_CORE_AUDIT.md](./ATLAS_CORE_AUDIT.md) · [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md) · [ATLAS_CORE_ROADMAP.md](./ATLAS_CORE_ROADMAP.md) · [ATLAS_CORE_ARCHITECTURE.md](./ATLAS_CORE_ARCHITECTURE.md)

> **Purpose:** This document is the canonical, ID-indexed specification for Atlas Core. Every requirement ID (`<MOD>-<SUB>-<NN>`) maps directly to [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md) and [ATLAS_CORE_ROADMAP.md](./ATLAS_CORE_ROADMAP.md). This specification defines desired target scope and **does not** imply that listed capabilities already exist.

---

## 1. Product Definition

Atlas OS is a comprehensive Human Resource Operating System designed to manage the complete employee lifecycle and day-to-day workforce operations of an organisation.

It must provide a unified platform for:

- HR administrators
- Business owners and founders
- Department heads and managers
- Finance and payroll teams
- Employees
- System administrators

**Core Guarantee:** Atlas Core must provide all essential HRMS capabilities without requiring customers to purchase additional plugins for basic HR operations. It must be configurable according to the organisation's size, structure, location, policies, and operational requirements.

**Core vs. Plugin Boundary:** Core Atlas provides shared HR infrastructure and essential HR functions. Advanced products such as **Atlas Hiring**, **Hirewise**, **Pulse**, **Standup**, **Duedate**, **Deskly**, **Atlas AI**, **Atlas Flow**, **Atlas Learn**, and **Atlas Insights** remain independently activatable optional plugins (see [Section 21](#21-core-vs-optional-plugins)).

---

## 2. Organisation Management (`ORG`)

### 2.1 Organisation Setup
- `ORG-2.1-01`: Organisation registration and configuration.
- `ORG-2.1-02`: Company name, logo, address, and contact details.
- `ORG-2.1-03`: Industry and organisation size.
- `ORG-2.1-04`: Country, state, city, and timezone.
- `ORG-2.1-05`: Currency and regional settings.
- `ORG-2.1-06`: Financial year configuration (e.g. April–March for India, January–December globally).
- `ORG-2.1-07`: Working days and weekly off configuration.
- `ORG-2.1-08`: Default working hours.
- `ORG-2.1-09`: Organisation-wide settings.

### 2.2 Multiple Legal Entities
- `ORG-2.2-01`: Multiple legal entities under one organisation.
- `ORG-2.2-02`: Independent company details (registration/CIN/TAN/GSTIN or local equivalents).
- `ORG-2.2-03`: Entity-specific employee assignment.
- `ORG-2.2-04`: Entity-specific policies.
- `ORG-2.2-05`: Entity-specific payroll configuration.
- `ORG-2.2-06`: Legal entity-level reporting.

### 2.3 Branch and Office Management
- `ORG-2.3-01`: Create, edit, and deactivate branches.
- `ORG-2.3-02`: Branch address and geographical information (coordinates/timezone/state).
- `ORG-2.3-03`: Branch administrators.
- `ORG-2.3-04`: Branch-specific working hours.
- `ORG-2.3-05`: Branch-specific holidays.
- `ORG-2.3-06`: Branch-specific attendance rules.
- `ORG-2.3-07`: Employee assignment to branches.
- `ORG-2.3-08`: Branch-level reports.

### 2.4 Department and Team Management
- `ORG-2.4-01`: Department creation and management (CRUD + deactivation).
- `ORG-2.4-02`: Team creation and management (CRUD + deactivation).
- `ORG-2.4-03`: Department heads.
- `ORG-2.4-04`: Team managers / leads.
- `ORG-2.4-05`: Employee assignment to departments and teams.
- `ORG-2.4-06`: Department hierarchy (parent/child departments).
- `ORG-2.4-07`: Department-level reporting.
- `ORG-2.4-08`: Department transfers (effective-dated & historically tracked).

### 2.5 Designation and Job Structure
- `ORG-2.5-01`: Designation master (create, edit, deactivate).
- `ORG-2.5-02`: Job titles and descriptions.
- `ORG-2.5-03`: Job grades and levels.
- `ORG-2.5-04`: Salary bands (min/mid/max per grade/designation).
- `ORG-2.5-05`: Job categories (e.g. Engineering, Ops, Sales, Support).
- `ORG-2.5-06`: Employment classifications (Full-time, Part-time, Contract, Intern, Consultant).
- `ORG-2.5-07`: Designation history per employee.

### 2.6 Organisation Hierarchy
- `ORG-2.6-01`: Reporting manager assignment (persisted & validated against cycles).
- `ORG-2.6-02`: Multiple levels of reporting (arbitrary depth).
- `ORG-2.6-03`: Dynamic organisation chart derived strictly from reporting relationships.
- `ORG-2.6-04`: Department-wise hierarchy view.
- `ORG-2.6-05`: Manager changes (effective-dated & historically recorded).
- `ORG-2.6-06`: Temporary / dotted-line / acting reporting arrangements.
- `ORG-2.6-07`: Vacancy and position tracking (headcount seats/positions).

---

## 3. Employee Management (`EMP`)

### 3.1 Employee Directory
- `EMP-3.1-01`: Centralised employee directory.
- `EMP-3.1-02`: Search and filters.
- `EMP-3.1-03`: Employee profile cards.
- `EMP-3.1-04`: Department and designation filters.
- `EMP-3.1-05`: Branch and location filters.
- `EMP-3.1-06`: Employment status filters.
- `EMP-3.1-07`: Bulk employee import (CSV/Excel with validation).
- `EMP-3.1-08`: Bulk employee export (permission-controlled CSV/Excel).
- `EMP-3.1-09`: Employee profile management (create/edit/deactivate/archive).

### 3.2 Complete Employee Profile
- **Personal information**
  - `EMP-3.2-01`: Full name & profile photograph.
  - `EMP-3.2-02`: Date of birth & gender (where voluntarily collected and legally appropriate).
  - `EMP-3.2-03`: Contact information (work/personal email, phone).
  - `EMP-3.2-04`: Residential address (current & permanent).
  - `EMP-3.2-05`: Emergency contacts (multiple, relationship, phone).
- **Employment information**
  - `EMP-3.2-06`: Employee ID (auto-generated configurable code per org/entity).
  - `EMP-3.2-07`: Joining date, employment type, employment status.
  - `EMP-3.2-08`: Department, designation, branch, legal entity, reporting manager.
  - `EMP-3.2-09`: Probation period & confirmation date.
  - `EMP-3.2-10`: Work location & working schedule / assigned shift.
- **Financial information**
  - `EMP-3.2-11`: Salary structure assignment (effective-dated).
  - `EMP-3.2-12`: Bank account details & payment info (encrypted/masked).
  - `EMP-3.2-13`: Applicable tax information (regime, exemptions/declarations).
- **Indian statutory information**
  - `EMP-3.2-14`: PAN (validated format, masked display).
  - `EMP-3.2-15`: UAN / PF details (EPF/EPS flags, previous member ID).
  - `EMP-3.2-16`: ESIC number & other applicable statutory identifiers.
- **Sensitive data protection**
  - `EMP-3.2-17`: Restricted access, field-level masking, and read/write audit trails for sensitive fields.

### 3.3 Employee Lifecycle Management
Every transition must append to an immutable employment history log rather than overwriting historical records:
- `EMP-3.3-01`: Employee creation & joining.
- `EMP-3.3-02`: Probation tracking & confirmation.
- `EMP-3.3-03`: Promotion & designation changes.
- `EMP-3.3-04`: Department transfers.
- `EMP-3.3-05`: Branch & legal entity transfers.
- `EMP-3.3-06`: Manager changes.
- `EMP-3.3-07`: Salary revisions (effective-dated).
- `EMP-3.3-08`: Employment status changes (active, notice, sabbatical, suspended, exited).
- `EMP-3.3-09`: Resignation workflow & notice period tracking.
- `EMP-3.3-10`: Termination & retirement.
- `EMP-3.3-11`: Rejoining (preserving prior tenure link without duplicate identities).
- `EMP-3.3-12`: Full & final (F&F) settlement handoff to payroll.
- `EMP-3.3-13`: Complete immutable employment history timeline.

---

## 4. Attendance Management (`ATT`)

### 4.1 Attendance Tracking
- `ATT-4.1-01`: Employee check-in & check-out (server-timestamped, tamper-resistant).
- `ATT-4.1-02`: Break tracking (multiple breaks per day, paid/unpaid duration).
- `ATT-4.1-03`: Working hours calculation (net of breaks, handles overnight shifts).
- `ATT-4.1-04`: Daily, weekly, and monthly attendance views & history.
- `ATT-4.1-05`: Late arrival detection (against assigned shift + grace period).
- `ATT-4.1-06`: Early departure detection.
- `ATT-4.1-07`: Missing punch detection (automated daily check).
- `ATT-4.1-08`: Half-day & absent-day identification (reconciled with leaves & holidays).

### 4.2 Attendance Modes
- `ATT-4.2-01`: Office, work-from-home, remote, and field attendance modes.
- `ATT-4.2-02`: Configurable location / geofence / IP restrictions.
- `ATT-4.2-03`: Optional GPS verification.
- `ATT-4.2-04`: Optional biometric & device-based attendance integration hooks.

### 4.3 Attendance Regularisation
- `ATT-4.3-01`: Employee correction / missing punch request submission with reason.
- `ATT-4.3-02`: Manager approval (and optional HR approval via workflow engine).
- `ATT-4.3-03`: Complete correction history & audit trail (original vs. adjusted values).

### 4.4 Shift Management
- `ATT-4.4-01`: Create, edit, and deactivate multiple shifts.
- `ATT-4.4-02`: Assign employees/groups to shifts (effective-dated).
- `ATT-4.4-03`: Fixed, rotating, night (overnight crossing midnight), and flexible shifts.
- `ATT-4.4-04`: Shift calendars & shift swap/change workflows.
- `ATT-4.4-05`: Shift-specific grace periods, break rules, and working hours.

### 4.5 Overtime Management
- `ATT-4.5-01`: Configurable overtime rules (daily/weekly threshold, multiplier, comp-off vs. payout).
- `ATT-4.5-02`: Automatic overtime calculation from verified attendance.
- `ATT-4.5-03`: Overtime requests & approval workflows.
- `ATT-4.5-04`: Overtime reports & payroll integration.

---

## 5. Leave Management (`LEV`)

### 5.1 Leave Types
- `LEV-5.1-01`: Pre-seeded standard types: Annual, Earned (EL), Casual (CL), Sick (SL), Unpaid (LOP), Compensatory Off, Maternity, Paternity, Bereavement.
- `LEV-5.1-02`: Custom leave types (configurable per country, entity, and organisation).

### 5.2 Leave Policies
- `LEV-5.2-01`: Create and manage multiple leave policies with effective dates.
- `LEV-5.2-02`: Assign policies to employee groups (entity/branch/dept/classification).
- `LEV-5.2-03`: Accrual frequency (monthly, quarterly, annual, upfront, tenure-based) & automated accrual jobs.
- `LEV-5.2-04`: Carry-forward rules, caps, and maximum balance.
- `LEV-5.2-05`: Leave encashment rules.
- `LEV-5.2-06`: Probation & eligibility restrictions (e.g. tenure/gender/marital applicability where lawful).
- `LEV-5.2-07`: Holiday and weekend exclusion (including optional sandwich-rule toggle).
- `LEV-5.2-08`: Negative leave balance rules.

### 5.3 Leave Operations
- `LEV-5.3-01`: Apply for leave (including half-day support and optional supporting attachment).
- `LEV-5.3-02`: View leave balance ledger & history (every accrual/deduction/adjustment traced).
- `LEV-5.3-03`: Cancel leave (before and post-approval cancellation policy).
- `LEV-5.3-04`: Manager approvals & configurable multi-level approvals (via Workflow Engine).
- `LEV-5.3-05`: HR balance adjustments with mandatory reason & audit trail.
- `LEV-5.3-06`: Automatic balance reservation (pending) and deduction/reversal (approved/rejected/cancelled).
- `LEV-5.3-07`: Team leave calendar (respecting privacy — availability visible without leaking sensitive reasons).
- `LEV-5.3-08`: Overlapping leave detection (DB-level exclusion + UI preview).
- `LEV-5.3-09`: Leave reports & exports.

### 5.4 Holiday Management
- `LEV-5.4-01`: Organisation holiday calendar (DB-backed single source of truth).
- `LEV-5.4-02`: Branch-specific & regional/state holidays.
- `LEV-5.4-03`: Optional / restricted holidays (employee opt-in quota).
- `LEV-5.4-04`: Recurring holidays, bulk holiday import (CSV), and updates.

---

## 6. Payroll Management (`PAY`)

Core Atlas provides essential payroll operations; advanced country-specific statutory filing packs may be packaged separately.

### 6.1 Employee Salary Structure
- `PAY-6.1-01`: Configurable earnings components (Basic, HRA, Special/LTA/Allowances, Bonuses, Incentives).
- `PAY-6.1-02`: Deductions & employer contributions (PF, ESI, PT, TDS, custom).
- `PAY-6.1-03`: Salary revisions with effective dates, proration, and full revision history.

### 6.2 Payroll Processing
- `PAY-6.2-01`: Monthly payroll cycles & cut-off dates (entity/org scoped).
- `PAY-6.2-02`: Employee-wise salary calculation engine (server-side, deterministic, reproducible).
- `PAY-6.2-03`: Attendance-based calculations, leave & LOP adjustments, and overtime integration.
- `PAY-6.2-04`: Bonus, incentive, variable pay, deductions, and arrears processing.
- `PAY-6.2-05`: Payroll review, multi-step approval (via Workflow Engine), locking, and immutable payroll history.

### 6.3 Payslip Management
- `PAY-6.3-01`: Automated payslip generation linked to `payroll_run_id` and employee salary snapshot.
- `PAY-6.3-02`: Employee payslip access & real PDF downloads (server-generated or structured PDF).
- `PAY-6.3-03`: Dynamic salary breakdown (no hardcoded splits), monthly & annual/YTD summaries.
- `PAY-6.3-04`: Payslip correction / revision history (immutable audit record).

### 6.4 Payroll Administration
- `PAY-6.4-01`: Payroll run creation, staging, validation checks, and status lifecycle.
- `PAY-6.4-02`: Payroll register (exportable CSV/Excel/PDF).
- `PAY-6.4-03`: Bank transfer export (configurable NEFT/RTGS/ACH formats).
- `PAY-6.4-04`: Payment status tracking & payroll reconciliation.
- `PAY-6.4-05`: Payroll audit history (every run edit/approval/unlock/disbursement).
- `PAY-6.4-06`: Full & final (F&F) settlement calculation (leave encashment, notice recovery, prorated salary, gratuity flag, pending expenses).

### 6.5 Statutory Payroll Configuration
- `PAY-6.5-01`: Configurable, effective-dated, versioned statutory rule tables for Indian PF (EPF/EPS/EDLI caps), ESI, state-wise Professional Tax (PT), and TDS (Old & New Regime slabs, surcharge, cess, deductions, Form 12BB inputs) — zero hardcoded rates in UI components.

---

## 7. Employee Self-Service (`ESS`)

### 7.1 Employee Dashboard
- `ESS-7.1-01`: Personal info snapshot, attendance summary, leave balance, upcoming holidays.
- `ESS-7.1-02`: Pending requests, recent notifications, payslip access, assigned tasks, important announcements.

### 7.2 Employee Actions
- `ESS-7.2-01`: Update permitted personal info only (strictly excluding HR-controlled fields like `title`, `joined_date`, `employee_id`, `role`, `account_status`, `lifecycle_status`).
- `ESS-7.2-02`: Apply for leave, view attendance, request attendance regularisation.
- `ESS-7.2-03`: Download payslips, submit expense claims, access & acknowledge documents.
- `ESS-7.2-04`: Raise HR requests, view company policies, track requests and approval statuses.

### 7.3 Manager Workspace
- `ESS-7.3-01`: Direct/indirect team attendance view.
- `ESS-7.3-02`: Team leave calendar.
- `ESS-7.3-03`: Unified pending approvals inbox (leave, regularisation, expenses, OT, transfers).
- `ESS-7.3-04`: Team employee info, team structure, team reports, and direct report management.

---

## 8. Document Management (`DOC`)

### 8.1 Employee Documents
- `DOC-8.1-01`: Structured storage for ID documents, address proof, educational certificates, contracts, offer/appointment/experience/relieving letters, tax documents, and other employee attachments.

### 8.2 Document Operations
- `DOC-8.2-01`: Secure private file uploads and signed downloads (linked to real Storage objects).
- `DOC-8.2-02`: Configurable document categories (per org).
- `DOC-8.2-03`: Document expiry dates and automated expiry notifications.
- `DOC-8.2-04`: Version history for employee & company documents.
- `DOC-8.2-05`: Granular access permissions (employee-only, manager, HR, confidential, public/org).
- `DOC-8.2-06`: Tamper-resistant document acknowledgement (timestamp, version, IP/actor, read-only fields) & optional e-signature integration hook.

### 8.3 Company Documents
- `DOC-8.3-01`: Employee handbook, company policies, HR circulars, internal notices.
- `DOC-8.3-02`: Policy acknowledgement tracking across workforce (who signed / pending).
- `DOC-8.3-03`: Document version management & rollback/archive.

---

## 9. Expense Management (`EXP`)

- `EXP-9.1-01`: Expense claim submission with receipt file uploads (Storage-backed, MIME/size validated).
- `EXP-9.1-02`: Configurable expense categories (Travel, Food & Accommodation, Local Conveyance, Internet, Learning, custom) with optional monthly/annual caps.
- `EXP-9.1-03`: Approval workflows routed via common Workflow Engine (anti-self-approval enforced in DB).
- `EXP-9.1-04`: Reimbursement tracking (pending → approved → queued for payroll/finance → paid) & claim rejection reasons.
- `EXP-9.1-05`: Expense history, department-wise expense reports, and finance exports (CSV/Excel).

*(Advanced corporate travel booking/management remains an optional add-on.)*

---

## 10. Workflow and Approval Engine (`WFL`)

### 10.1 Approval Workflows
- `WFL-10.1-01`: Configurable multi-level approval workflows (1..N sequential or parallel steps).
- `WFL-10.1-02`: Manager-based, department-head, role-based, HR, and Finance routing.
- `WFL-10.1-03`: Conditional approval rules (e.g. amount > ₹10,000, leave > 3 days, entity/branch).
- `WFL-10.1-04`: Delegated approvals (out-of-office acting approver with date window).
- `WFL-10.1-05`: Escalation rules & SLA reminders.
- `WFL-10.1-06`: Rejection, comment requirement, resubmission, and complete immutable approval history.

### 10.2 Workflow Coverage
- `WFL-10.2-01`: Common workflow engine backing: leave requests, attendance regularisation, expense claims, employee profile changes, salary revisions, employee transfers, document approvals, payroll approvals, and HR requests.

### 10.3 Task Management
- `WFL-10.3-01`: Assign tasks (both project-linked and standalone HR/workflow tasks), ownership, due dates, priority, status.
- `WFL-10.3-02`: Comments, attachments, subtasks, dependencies, task history, notifications, and overdue reminders.

---

## 11. HR Helpdesk and Employee Requests (`HLP`)

- `HLP-11.1-01`: Raise HR requests (employment letters, salary certificates, info corrections, asset requests, general HR queries).
- `HLP-11.1-02`: Configurable request categories, forms/fields, and automatic owner/queue assignment.
- `HLP-11.1-03`: Priority and SLA policies with breach escalation.
- `HLP-11.1-04`: Status lifecycle (open, in progress, waiting on employee, resolved, closed, reopened), comments/attachments, and complete resolution history.

---

## 12. Notification and Communication System (`NTF`)

### 12.1 Notification Channels
- `NTF-12.1-01`: In-app notifications (realtime inbox).
- `NTF-12.1-02`: Browser push notifications (Web Push + Service Worker).
- `NTF-12.1-03`: Email notifications (transactional provider adapter).
- `NTF-12.1-04`: Optional SMS & WhatsApp integration adapters.

### 12.2 Notification Events
- `NTF-12.2-01`: Event producers covering leave applications/decisions, attendance irregularities, pending approvals, payroll processing, payslip publication, document expiry, employee joining/exit, upcoming deadlines, and assigned tasks — all strictly authorized server-side (no open unguarded sender bypass).

### 12.3 Notification Administration
- `NTF-12.3-01`: User-level notification preferences enforced server-side across **all** channels.
- `NTF-12.3-02`: Organisation-level notification settings & daily digests.
- `NTF-12.3-03`: Delivery status tracking, failed delivery logs, retry mechanism (dead-letter/backoff).
- `NTF-12.3-04`: Editable notification templates with variable substitution & localisation.

---

## 13. Reporting and Analytics (`RPT`)

- `RPT-13.1-01`: **Employee reports:** directory export, headcount, new joiners, exits, employment status, department/designation/branch distribution, employment history.
- `RPT-13.2-01`: **Attendance reports:** daily, monthly, late arrivals, absenteeism, overtime, regularisation, shift attendance.
- `RPT-13.3-01`: **Leave reports:** utilisation, balances, department-wise leave, leave trends, pending requests.
- `RPT-13.4-01`: **Payroll reports:** payroll register, salary breakdown, deductions, employer contributions, LOP, reimbursements, payroll history.
- `RPT-13.5-01`: **Management dashboard:** total/active employees, joiners, exits, attendance & leave overview, workforce distribution, payroll overview, pending HR approvals, operational alerts.
- `RPT-13.6-01`: **Reporting tools:** date, department, branch, entity, and employee filters; CSV, Excel (`.xlsx`), and PDF exports; scheduled report delivery; permission-controlled reporting.

---

## 14. Access Control and Security (`SEC`)

### 14.1 Predefined Role-Based Access Control
- `SEC-14.1-01`: Predefined roles: Super Admin, Organisation Admin, HR Admin, HR Manager, Finance Admin, Department Head, Manager, Team Lead, Employee (plus Intern/Guest compatibility).

### 14.2 Custom Roles
- `SEC-14.2-01`: Create/edit custom roles per organisation.
- `SEC-14.2-02`: Granular module + action permissions (read/create/update/delete/approve/export).
- `SEC-14.2-03`: Data-level scoping (branch-level, department-level, entity-level access).

### 14.3 Data Visibility
- `SEC-14.3-01`: Enforced visibility scopes: Own, Direct Reports, Team, Department, Branch, Legal Entity, Organisation-wide, Confidential.

### 14.4 Security Controls
- `SEC-14.4-01`: Secure authentication & session management (with revocation/timeout controls).
- `SEC-14.4-02`: Working password recovery (forgot + reset) and invite acceptance flows.
- `SEC-14.4-03`: Multi-factor authentication (MFA / TOTP) support.
- `SEC-14.4-04`: Optional SSO (SAML 2.0 / OIDC).
- `SEC-14.4-05`: Database-level RLS & API authorisation on **every** tenant table.
- `SEC-14.4-06`: Tamper-proof server-written audit logs (real client IP/actor, no client spoofing).
- `SEC-14.4-07`: Sensitive data masking & encryption at rest (PAN, bank, statutory IDs, secrets).
- `SEC-14.4-08`: Secure private file storage with strict MIME/size checks & signed URLs.
- `SEC-14.4-09`: Rate limiting (API, auth, Edge Functions).
- `SEC-14.4-10`: Backup, point-in-time recovery, data retention/DPDP controls, and export permissions.

---

## 15. Administration and System Settings (`ADM`)

- `ADM-15.1-01`: Unified Admin Settings hub without developer intervention covering: organisation settings, branches, departments, designations, employees, roles, permissions, leave policies, attendance policies, shifts, holiday calendars, payroll settings, notification settings, approval configurations, document categories, expense categories, custom fields, import/export, audit logs, and integration settings.

---

## 16. Calendar and Scheduling (`CAL`)

- `CAL-16.1-01`: Organisation, employee, team, leave, holiday (DB-backed), and shift calendars.
- `CAL-16.1-02`: HR lifecycle events (joining, confirmation, probation review, contract expiry, birthdays/anniversaries opt-in).
- `CAL-16.1-03`: Optional Google Calendar integration (OAuth + Meet sync) and Microsoft Outlook integration.

---

## 17. Import, Export and Data Migration (`IMP`)

- `IMP-17.1-01`: Bulk employee import via CSV/Excel with column field mapping, validation, duplicate detection, dry-run preview, row-level error report, and import history.
- `IMP-17.1-02`: Bulk updates for existing employees/org records.
- `IMP-17.1-03`: Permission-controlled exports (employees, attendance, leave, payroll, expenses) & full organisation backup/data portability export.

---

## 18. Integration Framework (`INT`)

- `INT-18.1-01`: Versioned REST API (`/api/v1`) with OpenAPI documentation.
- `INT-18.1-02`: Scoped, hashed API keys & OAuth app credentials per organisation.
- `INT-18.1-03`: Outbound webhooks with HMAC signing, event subscriptions, delivery logs, and exponential-backoff retries.
- `INT-18.1-04`: Integration settings UI, external system ID mapping (`external_refs`), and connector adapters (Google Workspace, Microsoft 365, WhatsApp Business, Tally, accounting, biometric devices, banking/payments, e-signature — individual connectors activatable as plugins).

---

## 19. Multi-Tenancy and Configurability (`MTN`)

- `MTN-19.1-01`: Strict organisation-level (`organisation_id`) data isolation across every table, Storage path, Edge Function, Realtime channel, and cache key.
- `MTN-19.1-02`: Independent org settings, employee records, roles, policies, branding, workflows, and reporting.
- `MTN-19.1-03`: Organisation-specific plugin activation (`org_plugins` registry), usage limits/quotas, and subscription/entitlement hooks.
- `MTN-19.1-04`: Automated cross-tenant isolation tests proving zero leakage between organisations.

---

## 20. Core User Interface Requirements (`UIR`)

- `UIR-20.1-01`: Clean core navigation: Dashboard, People, Organisation, Attendance, Leave, Payroll, Expenses, Documents, Requests, Tasks, Calendar, Reports, Settings (plus Add-ons/Plugins).
- `UIR-20.2-01`: Role-based dashboards adapting to Organisation Admin, HR Admin, Finance, Manager, and Employee.
- `UIR-20.3-01`: Responsive desktop/mobile layouts, unified component library, global search, contextual actions, empty/loading/error states (never silent failures), confirmation dialogs for destructive ops, accessible forms, sortable/filterable data tables with bulk actions, and zero duplicated screens.

---

## 21. Core vs Optional Plugins

Optional products remain independently activatable via a data-driven plugin registry and integrate with Core Atlas through stable contracts without duplicating employee identities or core permissions:

| Product | Purpose | Core Contract Needed |
| :--- | :--- | :--- |
| **Atlas Hiring** | Advanced recruitment & ATS | `departments`, `designations`, `job_openings` → employee hire handoff |
| **Hirewise** | Public careers website & referrals | Read positions, write referrals/candidates, webhook events |
| **Pulse** | Engagement & anonymous surveys | Org/dept/branch cohorts (anonymity threshold), notifications |
| **Standup** | Async daily check-ins | Users/teams, optional task/project health signals |
| **Duedate** | Advanced statutory compliance calendar | `legal_entities`, `branches`, states, payroll/audit links |
| **Deskly** | Desks, meeting rooms & visitors | `branches`, `holidays`, `attendance_logs`, `calendar` |
| **Atlas AI** | Advanced HR AI assistant | RLS-scoped read adapters, PII redaction, prompt-injection guard |
| **Atlas Flow** | Visual automation builder | Domain events/webhooks, Workflow Engine triggers |
| **Atlas Learn** | Learning management (LMS) | Employee/dept assignments, skills, completion records |
| **Atlas Insights** | Advanced workforce intelligence | Read-only warehouse/aggregates, scoped permissions |

---

## 22. Non-Functional Requirements (`NFR`)

- `NFR-22.1-01`: Reliability, availability, and graceful error handling (zero silent mutation failures).
- `NFR-22.1-02`: Scalable modular-monolith architecture, DB indexing (including tenant + RLS keys), and pagination.
- `NFR-22.1-03`: Background job processing (accruals, missing punch checks, overdue reminders, digests, webhook retries, scheduled reports).
- `NFR-22.1-04`: Observability/error monitoring, immutable auditability, backups/PITR, and migration safety.
- `NFR-22.1-05`: API versioning, automated unit/integration/RLS/E2E testing, CI gates (including migrations & PR branches).
- `NFR-22.1-06`: WCAG accessibility, mobile responsiveness, data privacy (India DPDP Act / GDPR), configurable retention, and regional compliance.

---

## 23. Implementation Principles

1. Do not build duplicate employee databases.
2. Every employee must have one canonical identity.
3. All tenant-owned data must be organisation-scoped.
4. Do not hardcode country-specific HR rules.
5. Do not hardcode leave balances, shift timings, or salary rules.
6. Use configurable policy and rule engines.
7. All important employee changes must be historically traceable.
8. All financial and sensitive operations must be auditable.
9. All approvals must have clear ownership and status.
10. All modules must use common permissions.
11. Plugins must integrate with Core Atlas through defined contracts.
12. Do not introduce microservices without a demonstrated need.
13. Do not break existing working functionality while completing missing features.

---

## 24. Definition of Core Completion

Atlas Core is functionally complete when any customer organisation can independently:

- Set up its company, legal entities, and branches.
- Configure departments, teams, and designations.
- Add and manage employees with complete, historically traceable profiles.
- Manage the complete employee lifecycle (hire → confirm → promote/transfer → exit/F&F).
- Configure leave policies, balances, and branch/org holidays.
- Track attendance, shifts, overtime, and regularisation.
- Process essential payroll operations (statutory config, runs, payslips, exports, F&F).
- Handle employee expenses with receipt uploads and approval workflows.
- Manage secure employee and company documents.
- Handle HR helpdesk requests with SLAs.
- Configure multi-level approval workflows.
- Send reliable multi-channel notifications (in-app, push, email, optional SMS/WhatsApp).
- Generate permission-controlled HR, attendance, leave, and payroll reports.
- Control predefined and custom roles, permissions, and data visibility.
- Maintain tamper-proof audit logs.
- Import and export employee/operational data safely.
- Operate securely as an isolated tenant without requiring optional plugins.


---

> **Implementation Update (`2026-12-19`, branch `feat/atlas-core-implementation`):** Phases 0–4 Core implementation completed (migrations `032`–`036`, Edge Functions `notifications-worker`, `api-v1`, `webhooks-dispatcher`, 36/36 real-PostgreSQL PGlite DB tests, 155/155 Vitest unit tests, `oxlint` 0 errors, `tsc -b && vite build` clean). See `ATLAS_CORE_IMPLEMENTATION_TRACKER.md`, `SECURITY_AND_RLS_REPORT.md`, `DEPLOYMENT_AND_ENV_GUIDE.md`, `DB_MIGRATION_AND_BACKUP_GUIDE.md`, and `PRODUCTION_READINESS_CHECKLIST.md` for exact verified vs. external-credential status.
