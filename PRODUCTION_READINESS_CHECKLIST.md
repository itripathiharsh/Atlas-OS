# Atlas OS Core — Production Readiness Checklist

## Verified Locally (Automated)
- [x] **Clean-DB migrations `001`–`036`** apply with zero errors on PostgreSQL (PGlite).
- [x] **Multi-tenant isolation (`RESTRICTIVE` RLS)** verified across Org A vs Org B & spoofed JWT claims.
- [x] **Critical bugs `BUG-01`–`BUG-21`** remediated with regression tests.
- [x] **RBAC & Custom Roles** (`has_permission()`, scoped assignments, `salary_bands` restricted).
- [x] **Workflow & Approval Engine** (multi-step, delegation, SLA, mandatory reject reason, anti-self-approval).
- [x] **Payroll Engine Financial Precision** (PF cap, ESI, KA PT slab, FY26 TDS 87A rebate, LOP/OT/reimbursements, locked run immutability).
- [x] **PDF Payslip Generation** (valid pure-TS PDF 1.4 binary), Register CSV, NEFT CSV exports.
- [x] **Sensitive PII Masking & Audit** (`SENSITIVE_PII_VIEWED` audit log, strict own/HR RLS).
- [x] **Attendance Regularisation & Leave Ledger** (anti-self-approval, `AFTER UPDATE` sync, working-day holiday exclusion, immutable ledger, privacy-safe team calendar).
- [x] **HR Helpdesk, Import Wizard, Plugin Registry, API v1 + OpenAPI, HMAC Webhooks, DPDP DSAR** migrated and DB-tested.
- [x] **Static Quality Gates:** `oxlint` (0 errors), `tsc -b && vite build`, `check-secrets` (0 leaks), Vitest unit & DB suites passing.
- [x] **Strict D-Drive Policy:** All dependencies, caches, temp outputs, and code reside on `D:\`.

## Requires Live Staging Credentials Before Go-Live
- [ ] Run `supabase db push` on staging Supabase Postgres 15+ and confirm `btree_gist` exclusion constraint in `028`.
- [ ] Configure `RESEND_API_KEY` + `EMAIL_FROM` + `NOTIFICATIONS_WORKER_SECRET` and verify end-to-end email delivery & retry behavior.
- [ ] Configure `WEBHOOK_DISPATCHER_SECRET` and test HMAC verification against a live staging webhook endpoint.
- [ ] Configure Supabase Auth SMTP, redirect URLs (`/reset`, `/invite`, `/setup`), and TOTP MFA enforcement policy.
- [ ] Upload/download a receipt and policy PDF against live private `atlas-files` Storage bucket under 2 separate test organisations.
- [ ] Enable Supabase Daily Backups + PITR and execute a staging restore drill.
- [ ] Provision `pg_cron` schedules for outbox workers, overdue tasks, workflow escalations, and HR ticket SLA escalations.
- [ ] Run Playwright E2E suite against staging URL (`tests/e2e/`).
- [ ] Bootstrap first `super_admin` via trusted SQL Editor (no hardcoded bootstrap emails remain).
- [ ] Optional: configure `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `GROQ_API_KEY`, `Leadwise` API key, or SAML/OIDC SSO.
- [ ] Legal review of statutory rule configs (`PF`/`ESI`/`PT`/`TDS`) by qualified Indian payroll CA/counsel before running live employee salaries.
