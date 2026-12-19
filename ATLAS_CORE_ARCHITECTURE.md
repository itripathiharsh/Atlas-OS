# Atlas OS — Target Core Architecture (`ATLAS_CORE_ARCHITECTURE.md`)

**Document Type:** Architecture & Evolution Blueprint  
**Approach:** Modular Monolith · Multi-tenant (Shared Schema + Strict RLS) · API-first · Supabase/Postgres  
**Baseline Audited:** Branch `redesign-india-hrms-addons` · Commit `c714a98` · `2026-12-19`  
**Companion Docs:** [ATLAS_CORE_PRD.md](./ATLAS_CORE_PRD.md) · [ATLAS_CORE_AUDIT.md](./ATLAS_CORE_AUDIT.md) · [ATLAS_CORE_GAP_MATRIX.md](./ATLAS_CORE_GAP_MATRIX.md) · [ATLAS_CORE_ROADMAP.md](./ATLAS_CORE_ROADMAP.md)

> **Principle 12:** Stay a **modular monolith** on React + TypeScript + Vite + Supabase (Postgres, RLS, Realtime, Storage, Edge Functions, `pg_cron`/`pgmq`). Do **not** split into microservices until concrete throughput, compliance, or team-scaling bottlenecks demand it.

---

## 1. Current vs. Target Architecture

### Current State (Single-Tenant Work OS + Partial HRMS)
- One implicit organisation per Supabase project (zero `organisation_id` columns across migrations `001`–`031`).
- Auth identity (`auth.users`) maps 1:1 to `public.profiles` containing mixed auth, HR, org-placement, and UI state.
- Role enforcement uses a static enum (`user_role`) plus duplicated checks between `accessControlService.ts` and inconsistent SQL helpers (`is_admin_or_super`, `is_manager_or_above`, `is_hr`).
- HRMS modules (`attendance_logs`, `leave_balances`, `payroll_runs`, `payslips`, `expense_claims`, `hr_documents`, `performance_*`, `job_openings`, `candidates`, `it_assets`) sit alongside Work OS modules (`projects`, `tasks`, `meetings`, `decisions`, `knowledge_documents`, `channels`, `messages`, `partners`).
- Only 3 Edge Functions exist (`google-integration`, `extensions`, `nexus-ai`); there is no transactional email worker, background job processor, PDF generator, webhook dispatcher, or versioned REST API.
- Dev mode falls back to an in-memory `mockSupabase.ts` client seeded by `mockSeedIndia.ts`, which masks real Postgres schema/RLS bugs (e.g., missing `holidays.region`, missing `meetings.scheduled_at`, swallowed errors in `hrms2026Service.ts`).

### Target State (Multi-Tenant HRMS Modular Monolith)

```mermaid
flowchart TD
  subgraph Clients["Clients & External Consumers"]
    Web["Atlas Web App (React 19 + TS)"]
    Mobile["Responsive Mobile Web / PWA"]
    Ext["External Systems & Plugins"]
  end

  subgraph Edge["API & Edge Layer (Supabase Edge Functions)"]
    API["REST API v1 Gateway (/v1/*)"]
    AuthFn["Auth / Invite / MFA / SSO"]
    WorkFn["Domain Actions (Payroll, Import, PDF)"]
    NotifyFn["Notification Worker (Email / Push / WA)"]
    HookFn["Webhook Dispatcher (HMAC + Retry)"]
    PluginFn["Plugin / Extension Proxy (AES-256-GCM)"]
  end

  subgraph Core["Core Platform Services (Postgres Functions + Domain Modules)"]
    RBAC["Permission & Data-Scope Engine"]
    WFL["Common Workflow & Approval Engine"]
    POL["Versioned Policy & Rule Engine"]
    AUD["Immutable Server-Side Audit Log"]
    EVT["Transactional Outbox / Domain Events"]
  end

  subgraph Data["Supabase Data Plane (Strict organisation_id + RLS)"]
    PG["PostgreSQL (Multi-Tenant Schema)"]
    ST["Private Storage (org_id/... Paths)"]
    RT["Realtime (Org-Scoped Channels)"]
    CRON["pg_cron + Async Job Queue"]
  end

  Web --> PG
  Web --> API
  Web --> RT
  Mobile --> Web
  Ext --> API
  API --> WorkFn
  API --> PluginFn
  AuthFn --> PG
  WorkFn --> PG
  WorkFn --> ST
  WorkFn --> EVT
  PG --> RBAC
  PG --> WFL
  PG --> POL
  PG --> AUD
  PG --> EVT
  CRON --> NotifyFn
  CRON --> HookFn
  CRON --> WorkFn
  EVT --> NotifyFn
  EVT --> HookFn
```

---

## 2. Canonical Multi-Tenant Data Model

### Non-Destructive Evolution Strategy
To satisfy Principle 13 (*do not break existing working functionality*):
1. Introduce `public.organisations` and seed a default organisation row during migration for any existing single-tenant deployment.
2. Add **nullable** `organisation_id UUID REFERENCES public.organisations(id)` to every existing tenant table, backfill to the default org, add indexes `(organisation_id, ...)` **before** switching columns to `NOT NULL`.
3. Keep `profiles.id = auth.users.id` as the global user identity (never duplicate user auth tables), and introduce `org_memberships` + `employees` as the canonical tenant-scoped HR record so a single person can theoretically belong to multiple customer orgs (or rejoin an org) without duplicate auth identities.
4. Keep existing Work OS tables (`projects`, `tasks`, `meetings`, `decisions`, `knowledge_documents`, `files`, `channels`, `messages`, `partners`) cleanly scoped by `organisation_id` — reusing the **same** identity, permission, file, audit, and notification infrastructure.

### Core Entity Relationship Diagram

```mermaid
erDiagram
  ORGANISATIONS ||--o{ LEGAL_ENTITIES : owns
  ORGANISATIONS ||--o{ BRANCHES : operates
  ORGANISATIONS ||--o{ DEPARTMENTS : organizes
  ORGANISATIONS ||--o{ DESIGNATIONS : defines
  ORGANISATIONS ||--o{ ORG_MEMBERSHIPS : contains
  ORGANISATIONS ||--o{ ROLES : configures
  ORGANISATIONS ||--o{ ORG_PLUGINS : activates

  LEGAL_ENTITIES ||--o{ BRANCHES : hosts
  DEPARTMENTS ||--o{ DEPARTMENTS : parent_of
  DEPARTMENTS ||--o{ TEAMS : contains
  DESIGNATIONS }o--|| JOB_GRADES : maps_to

  PROFILES ||--o{ ORG_MEMBERSHIPS : holds
  ORG_MEMBERSHIPS ||--|| EMPLOYEES : anchors
  EMPLOYEES }o--|| LEGAL_ENTITIES : assigned_to
  EMPLOYEES }o--|| BRANCHES : works_at
  EMPLOYEES }o--|| DEPARTMENTS : belongs_to
  EMPLOYEES }o--o| TEAMS : in_team
  EMPLOYEES }o--|| DESIGNATIONS : holds_title
  EMPLOYEES }o--o| EMPLOYEES : reports_to

  EMPLOYEES ||--o{ REPORTING_LINES : dotted_or_temp
  EMPLOYEES ||--o{ EMPLOYMENT_HISTORY : records
  EMPLOYEES ||--o{ EMPLOYEE_COMPENSATION : paid_via
  EMPLOYEES ||--o| EMPLOYEE_STATUTORY_IDS : encrypted_ids
  EMPLOYEES ||--o{ EMPLOYEE_DOCUMENTS : owns

  EMPLOYEES ||--o{ ATTENDANCE_LOGS : clocks
  SHIFTS ||--o{ SHIFT_ASSIGNMENTS : schedules
  EMPLOYEES ||--o{ SHIFT_ASSIGNMENTS : assigned

  LEAVE_POLICIES ||--o{ LEAVE_POLICY_RULES : specifies
  EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
  EMPLOYEES ||--o{ LEAVE_BALANCES : holds_ledger

  LEGAL_ENTITIES ||--o{ PAYROLL_RUNS : runs
  PAYROLL_RUNS ||--o{ PAYSLIPS : generates
  EMPLOYEES ||--o{ EXPENSE_CLAIMS : submits
  EMPLOYEES ||--o{ HR_REQUESTS : raises

  WORKFLOW_DEFINITIONS ||--o{ WORKFLOW_INSTANCES : instantiates
  WORKFLOW_INSTANCES ||--o{ WORKFLOW_STEPS : tracks
```

### Key Table Groups

| Domain | New / Evolving Tables | Notes |
| :--- | :--- | :--- |
| **Tenancy & Org** | `organisations`, `org_settings`, `legal_entities`, `branches`, `departments` (+ `parent_id`, `branch_id`, `organisation_id`, `active`), `teams` (+ `organisation_id`, `active`), `job_grades`, `designations`, `positions` | Single hierarchy source; `departments`/`teams` keep existing IDs. |
| **Identity & Employee** | `profiles` (global user info only), `org_memberships` (`user_id`, `organisation_id`, `status`, `is_default`), `employees` (canonical HR record, `employee_code`, `lifecycle_status`, `probation_end`, `confirmation_date`, `manager_id`, `employment_type`), `employee_personal_details` (DOB, address, emergency contacts), `employee_statutory_ids` (encrypted PAN/UAN/ESIC/bank), `employment_history` (immutable ledger), `reporting_lines` (dotted/temporary) | Splits public directory fields from sensitive PII & payroll fields (preventing column-level leakage). |
| **Access Control** | `roles` (system + custom per org), `permissions` (catalog: `module.resource.action`), `role_permissions`, `user_role_assignments` (optional `scope_type`: `org`/`entity`/`branch`/`dept`, `scope_id`) | Replaces fragmented hardcoded enum checks with one SQL evaluator: `has_permission(org, perm, scope_ctx)`. |
| **Attendance & Shifts** | `shifts`, `shift_assignments`, `attendance_policies`, `attendance_logs` (immutable punch events + computed summary), `attendance_breaks`, `attendance_regularisations`, `overtime_rules`, `overtime_requests` | Punch corrections go through `attendance_regularisations`, never direct employee UPDATEs. |
| **Leave & Holidays** | `leave_types`, `leave_policies`, `leave_policy_assignments`, `leave_balance_ledger` (append-only journal) + `leave_balances` (materialized current), `leave_requests`, `holidays` (+ `organisation_id`, `branch_id`, `region`, `holiday_type`, `is_optional`, `recurring`), `optional_holiday_selections` | Fixes missing `holidays.region`, unifies `AttendanceScreen` & `LeaveScreen` onto one DB source. |
| **Payroll & Statutory** | `salary_components`, `salary_structures`, `employee_salary_assignments`, `statutory_rule_versions` (effective-dated PF/ESI/PT/TDS slabs), `payroll_runs` (`legal_entity_id`, `locked_at`, `cycle`), `payroll_run_items`, `payslips` (`payroll_run_id` FK, immutable snapshot JSONB, `revision`), `fnf_settlements`, `tax_declarations` | Server-side calculation inside Edge Function / SQL RPC; client never computes statutory totals. |
| **Expenses & Helpdesk** | `expense_categories`, `expense_claims` (+ `receipt_file_id`, `reimbursement_status`, `payroll_run_id`), `hr_request_categories`, `hr_requests`, `hr_request_comments`, `sla_policies` | Receipts stored in private `atlas-files` bucket under `{org_id}/expenses/{user_id}/...`. |
| **Documents** | `document_categories`, `files` (storage backing), `employee_documents` (links `file_id`, `category_id`, `expiry_date`, `version`, `visibility`), `company_documents`, `document_acknowledgements` (append-only signature record) | Replaces metadata-only `hr_documents` while preserving acknowledgement records. |
| **Workflow & Tasks** | `workflow_definitions`, `workflow_steps_config`, `workflow_delegations`, `workflow_instances`, `workflow_step_actions`, `tasks` (make `project_id` nullable for HR/workflow tasks, add `entity_type`/`entity_id`) | Single engine powering all 9 approval types. |
| **Platform Infra** | `domain_events` (transactional outbox), `notifications`, `notification_templates`, `notification_deliveries` (channel, status, retries, error), `audit_logs` (trigger-only writes, no client INSERT), `import_jobs`, `import_job_rows`, `report_schedules`, `custom_field_definitions`, `custom_field_values` | Reliable async processing and full traceability. |
| **Integrations & Plugins** | `plugin_registry` (data-driven catalog), `org_plugins` (replaces hardcoded `org_extensions` CHECK), `plugin_secrets` (AES-256-GCM, zero client policies), `api_keys` (SHA-256 hashed), `webhook_subscriptions`, `webhook_deliveries`, `external_refs` | Clean extension contract for all optional By HVT / Atlas add-ons. |

---

## 3. Common Permission & Data-Visibility Model

Every table and API endpoint must delegate authorization to **one canonical server-side contract** (never diverging between `accessControlService.ts` and SQL helpers):

1. **Tenant check:** `organisation_id = current_org_id()` where `current_org_id()` is derived strictly from the verified JWT claim / `org_memberships` lookup (`account_status = 'active'`).
2. **Permission check:** `public.has_permission(p_org_id, p_permission_key)` — e.g. `employees.pii.read`, `payroll.runs.approve`, `leave.requests.approve`, `reports.payroll.export`.
3. **Scope check (data visibility):** Each `user_role_assignments` row carries a scope:
   - `own`: `employee.user_id = auth.uid()`
   - `direct_reports`: `employee.manager_id = my_employee_id()`
   - `team`: `employee.team_id IN (my_managed_teams)`
   - `department`: `employee.department_id IN (my_managed_departments)` (recursive via `parent_id`)
   - `branch`: `employee.branch_id IN (assigned_branch_ids)`
   - `entity`: `employee.legal_entity_id IN (assigned_entity_ids)`
   - `org`: entire `organisation_id`
   - `confidential`: explicit grant + owner + HR/Compliance Admin only
4. **Never infer privilege from free-text department names or titles** (removes the critical `is_hr()` bug in `025_hr_people_operations.sql:46` and `isCEO()` title regex in `accessControlService.ts:44`).
5. **Sensitive column isolation:** Directory views query a safe view (`v_employee_directory` — name, avatar, work email, designation, dept, branch, manager). Compensation, PAN, UAN, ESIC, bank account, DOB, and home address live in restricted tables with separate RLS and masked read RPCs that log access to `audit_logs`.
6. **Frontend sync:** A single RPC `get_my_effective_permissions(org_id)` hydrates the UI router, sidebar, and button states from the exact DB rules.

---

## 4. Common Workflow & Approval Engine

```mermaid
sequenceDiagram
  actor Emp as Employee
  participant Svc as Domain Service / API
  participant WFL as Workflow Engine (SQL/Edge)
  participant DB as Domain Table
  participant EVT as domain_events Outbox
  participant NTF as Notification Worker

  Emp->>Svc: Submit Leave / Expense / Regularisation / Transfer
  Svc->>DB: INSERT record (status = 'pending')
  Svc->>WFL: start_workflow(org_id, entity_type, entity_id, context_json)
  WFL->>WFL: Match active workflow_definition + evaluate conditions
  WFL->>WFL: Resolve step 1 approver (manager / dept_head / role / delegation)
  WFL->>DB: Create workflow_instance + step(s)
  WFL->>EVT: Emit approval.requested
  EVT->>NTF: Dispatch in-app + push + email (with dedupe_key)
  Note over WFL: SLA timer checked by pg_cron -> escalate / remind
  actor Mgr as Approver (not requester!)
  Mgr->>WFL: decide_step(instance_id, 'approve' | 'reject', comment)
  WFL->>WFL: Verify auth.uid() = assigned/delegated approver & <> requester
  WFL->>WFL: Record immutable step action + audit log
  alt More steps remain
    WFL->>EVT: Emit approval.requested (next step)
  else Final decision reached
    WFL->>DB: Update domain record atomically (e.g. leave approved + ledger debit)
    WFL->>EVT: Emit approval.completed
    EVT->>NTF: Notify requester + downstream (e.g. Payroll / Tasks)
  end
```

Key invariants:
- **No self-approval** enforced in the DB function regardless of role (except explicit org-configured single-owner bypass logged as an override).
- **Terminal decisions are immutable** — changing an approved record requires a separate reversal/adjustment request.
- **Delegations** are date-bounded and logged with both `acting_actor_id` and `delegated_from_id`.
- **Same engine** handles: leave, attendance regularisation, overtime, expense claims, profile change requests, salary revisions, employee transfers, document approvals, payroll run approvals, and HR helpdesk escalations.

---

## 5. Policy & Rule Engine (India-First, Globally Configurable)

- **No hardcoded numbers in React components.** Replace `SHIFT_START = '09:30'`, `SHIFT_HOURS = 9`, `PROFESSIONAL_TAX = 200`, `basic = 0.57 * base_salary`, `22/12/8/10` default leave balances, and static `INDIAN_HOLIDAYS`.
- All policies carry `(organisation_id, legal_entity_id?, effective_from, effective_to, version, status, rules_json)` validated by Zod/JSON-schema on write.
- **Statutory pack seeding:** Maintain versioned system templates (`country_code = 'IN'`, `state_code = 'MH'|'KA'|...`) for PF/ESI/PT/TDS that orgs clone or adopt into effective-dated rows — so law changes require data updates, never code deploys.
- **Calculation runs server-side** (deterministic SQL/Edge Functions) and writes immutable snapshots (`payroll_run_items`, `payslips.breakdown_json`, `leave_balance_ledger`) so historical payslips never silently change when a policy updates later.

---

## 6. Platform Infrastructure Modules

### Immutable Audit Logging
- Revoke direct client `INSERT` on `audit_logs` (fixing `006_auth_hardening.sql:145`).
- Write audit rows strictly via `SECURITY DEFINER` triggers on sensitive tables (`profiles`, `employees`, `employee_statutory_ids`, `employee_compensation`, `roles`, `user_role_assignments`, `leave_requests`, `leave_balance_ledger`, `attendance_regularisations`, `payroll_runs`, `payslips`, `expense_claims`, `document_acknowledgements`) and trusted Edge Functions capturing real request IP from server headers (`x-forwarded-for`), user agent, `before_json`, and `after_json`.
- Redact secrets/PAN/bank numbers inside audit payloads.

### Transactional Outbox & Multi-Channel Notifications
- Remove the open unguarded `p_context_type IS NULL` branch in `send_notification()`.
- Domain triggers/RPCs append events into `domain_events`; a scheduled/invoked Edge Function fan-outs to `notification_deliveries` per channel:
  - **In-app** (`notifications` + Realtime)
  - **Browser Push** (real VAPID Web Push + existing `public/sw.js`)
  - **Email** (provider adapter interface: Resend / SES / SMTP)
  - **Optional SMS / WhatsApp** (plugin adapters)
- Track `status` (`queued`, `sent`, `delivered`, `failed`), `attempts`, `next_retry_at`, and `last_error` with exponential backoff and org/user preference enforcement for **every** channel.

### Document Storage & Security
- Partition private bucket `atlas-files` paths strictly by tenant: `{organisation_id}/{module}/{entity_id}/{uuid}_{sanitized_filename}`.
- Enforce Storage RLS matching `organisation_id` + `files`/`employee_documents` authorization rules (including confidential HR docs).
- Enforce server-side MIME allowlist, file-size limits, optional malware scan hook, and short-lived signed URLs (e.g. 5–15 min for PII/payroll docs).

### Reporting & Exports
- Dedicated server-side query/export service enforcing permission + scope (`reports.*.export`) before generating CSV, `.xlsx`, or PDF.
- Parameterised filters: date range, `legal_entity_id`, `branch_id`, `department_id`, `designation_id`, `employee_id`, `status`.
- Log every bulk/sensitive export to `audit_logs` (actor, filter, row count, timestamp).
- Scheduled reports run via `pg_cron` → Edge Function → stored temporarily in private bucket / emailed as signed link.

### Core ↔ Plugin Contract & API v1
- Replace hardcoded `CHECK (extension_id IN ('leadwise', 'recap'))` in `031_extensions.sql` with:
  - `plugin_registry` (metadata, required permissions, webhook events, surfaces)
  - `org_plugins` (`organisation_id`, `plugin_id`, `enabled`, `config_json`, `workspace_url`, `plan_tier`)
  - `plugin_secrets` (AES-256-GCM encrypted, tenant-keyed, zero client policies)
- Versioned REST API (`/functions/v1/api-v1/...` or dedicated API worker) with:
  - Bearer API keys (SHA-256 hashed with prefix, org-scoped, permission-scoped, revocable, rate-limited)
  - OpenAPI 3.1 spec + interactive docs
  - Standardised pagination, filtering, `idempotency-key` support, and uniform error envelopes
  - HMAC-SHA256 signed outbound webhooks (`X-Atlas-Signature`, timestamp replay guard, retry queue, delivery log UI)

---

## 7. Non-Functional & Compliance Design

- **Indexes & Performance:** Composite indexes leading with `organisation_id` on every tenant table (`(organisation_id, work_date)`, `(organisation_id, status)`, `(organisation_id, department_id)`). Cursor/limit pagination on all directory, attendance, leave, audit, and notification lists.
- **Database Safety:** Forward-only idempotent migrations; automated CI step running `supabase db reset` + pgTAP/RLS cross-tenant isolation tests on every PR (including feature branches — fix `.github/workflows/ci.yml` which currently triggers only on `main`/`master`).
- **Rate Limiting:** Auth, Edge Function API gateway, webhook ingestion, and export endpoints behind token-bucket rate limits (Supabase/Cloudflare/DB counter).
- **Backup, Recovery & Privacy (India DPDP / GDPR):** Daily automated DB backups + PITR, org-level data export (portability), configurable retention schedules (e.g. exit records, audit logs, statutory payroll retention 8 yrs), consent records, and right-to-erasure anonymisation rules for non-statutory fields.
- **Single-Tenant Mock Parity Rule:** In dev mock mode (`mockSupabase.ts`), never mask missing columns or RLS checks — keep a schema parity check test and run CI/staging against real local/preview Supabase Postgres.
- **Observability:** Structured JSON logs in Edge Functions (correlation ID, `org_id`, redacted PII), Sentry/error telemetry hook, and health-check endpoint for API/workers.


---

> **Implementation Update (`2026-12-19`, branch `feat/atlas-core-implementation`):** Phases 0–4 Core implementation completed (migrations `032`–`036`, Edge Functions `notifications-worker`, `api-v1`, `webhooks-dispatcher`, 36/36 real-PostgreSQL PGlite DB tests, 155/155 Vitest unit tests, `oxlint` 0 errors, `tsc -b && vite build` clean). See `ATLAS_CORE_IMPLEMENTATION_TRACKER.md`, `SECURITY_AND_RLS_REPORT.md`, `DEPLOYMENT_AND_ENV_GUIDE.md`, `DB_MIGRATION_AND_BACKUP_GUIDE.md`, and `PRODUCTION_READINESS_CHECKLIST.md` for exact verified vs. external-credential status.
