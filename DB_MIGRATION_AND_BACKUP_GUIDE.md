# Atlas OS Core — Database Migration & Backup Guide

## 1. Migration Inventory (`001`–`036`)
| Range | Summary |
| :--- | :--- |
| `001`–`031` | Baseline schema, auth/RLS hardening, projects/tasks/knowledge/files, HR ops, leave (`028` GiST overlap exclusion, `029` immutability), HRMS suite (`030`), extensions (`031`). |
| `003` (patched) | Fixed non-hex UUIDs (`t1111...` → `e1111...`) that broke clean-DB migrations (`BUG-20`). |
| `007` (patched) | Guarded `project_doubts` policy block until `008` creates the table (`BUG-21`). |
| `032_phase0_critical_fixes.sql` | Strict role-only `is_hr()`/`is_ceo_or_admin()`, immutable `audit_logs`, `holidays.region`, server-timestamped tamper-proof attendance, anti-self-approval expenses, ack-only HR docs, `send_notification()` spam closure, `payslips.payroll_run_id`, removed hardcoded bootstrap emails. |
| `033_phase1_multitenancy_org_rbac_workflow.sql` | `organisations`, `org_settings`, `org_memberships`, non-destructive `organisation_id` backfill + `AS RESTRICTIVE` tenant RLS on all tenant tables + Storage prefix isolation, legal entities, branches, grades, designations, salary bands, positions, reporting lines, custom RBAC, multi-step workflow engine, transactional outbox & notification deliveries. |
| `034_phase2_hr_attendance_leave.sql` | Canonical `employees` (auto `EMP-0001`), restricted personal/statutory/bank tables + audited `get_employee_sensitive_masked()`, immutable `employment_history`, configurable onboarding templates, shifts, breaks, attendance regularisation (`AFTER UPDATE` sync), overtime, leave types/policies/append-only ledger, branch/regional/optional holidays, privacy-safe team leave calendar. |
| `035_phase3_payroll_docs_expenses_reports.sql` | Salary components/structures/assignments, effective-dated Indian statutory rules (PF/ESI/PT/TDS New & Old FY26), `calculate_payroll_run()`, locked run immutability triggers, F&F settlements, document categories, company documents, immutable acknowledgements, expense categories/caps/UTR tracking, report schedules. |
| `036_phase4_helpdesk_api_webhooks_compliance.sql` | Nullable `tasks.project_id`, HR helpdesk (`HRQ-0001`, SLA, internal HR comments), import jobs, data-driven `plugin_registry`/`org_plugins`, hashed `api_keys`, `webhook_subscriptions`/`webhook_deliveries`, `external_refs`, DPDP `retention_policies`/`privacy_consents`/`dsar_requests`. |

---

## 2. Multi-Tenancy Backfill Strategy (Non-Destructive)
- Migration `033` seeds canonical default organisation `00000000-0000-4000-8000-000000000001`.
- Every legacy row across all existing tables receives `organisation_id = '00000000-0000-4000-8000-000000000001'` before `SET NOT NULL`.
- All existing UUID primary keys and foreign keys remain intact.
- Existing `org_extensions` rows are preserved and mirrored into `org_plugins`.
- Global unique constraints that collide across tenants (`payroll_runs.period`, `it_assets.tag`) were converted to composite unique indexes `(organisation_id, ...)`.

---

## 3. Clean-DB & Upgrade Verification
- All migrations `001`–`036` are tested automatically from a clean PostgreSQL instance using `@electric-sql/pglite` (`npm run test:db`).
- **Pre-production live check required:** `028_leave_realtime_and_conflicts.sql` uses PostgreSQL's `btree_gist` extension for the overlapping-leave exclusion constraint. PGlite WASM omits `btree_gist`; verify `028` directly against a real Supabase/PostgreSQL 15+ instance during staging deploy.

---

## 4. Backup, PITR & Recovery Runbook
1. **Automated Backups:** Enable Supabase **Daily Backups** + **Point-in-Time Recovery (PITR)** on production plans (minimum 7-day retention; 30-day recommended for payroll compliance).
2. **Pre-Migration Snapshot:** Before running any new migration in production:
   ```bash
   pg_dump --format=custom --no-owner --file=atlas_pre_deploy_$(date +%Y%m%d).dump "$DATABASE_URL"
   ```
3. **Rollback Strategy:** Migrations are forward-only transactional DDL (`BEGIN; ... COMMIT;`). If a migration fails, PostgreSQL rolls back atomically. If a post-deploy issue occurs, restore the pre-migration snapshot or revert via PITR to the pre-deploy timestamp.
4. **Tenant Data Portability:** Admins can export organisation JSON snapshots anytime from `/import-export → Export Org Backup JSON`.
5. **Restore Drill:** Test restoring a staging backup quarterly and verify `npm run test:db` + `/reports` row counts match source checksums.
