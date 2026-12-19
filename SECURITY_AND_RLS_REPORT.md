# Atlas OS Core — Security & Row Level Security Verification Report

**Date:** 2026-12-19  
**Branch:** `feat/atlas-core-implementation`  
**Verification Engine:** Real PostgreSQL via `@electric-sql/pglite` (`tests/db/*.test.ts`) + Vitest unit regression checks + `scripts/check-secrets.js`

---

## 1. Critical Findings Remediated (`BUG-01` – `BUG-21`)
| Bug | Severity | Fix Summary | Verified By |
| :--- | :---: | :--- | :--- |
| `BUG-01` | CRITICAL | Added `ceo`, `hr`, `intern` to `VALID_ROLES` in `authService.ts` | Unit tests |
| `BUG-02` | CRITICAL | Fixed `ceoService.ts` non-existent `scheduled_at` query to use `date`/`starts_at` | Unit tests |
| `BUG-03` | CRITICAL | Added `holidays.region` + HR RLS policy in `032` | DB tests (`phase0`) |
| `BUG-04` | CRITICAL | Added `/forgot`, `/reset`, `/invite`, `/setup` flows + Supabase reset methods | Unit tests |
| `BUG-05` | CRITICAL | Removed free-text department name privilege escalation from `is_hr()` | DB tests (`phase0`) |
| `BUG-06` | CRITICAL | Added `is_ceo_or_admin()` + CEO RLS read policies on audit/projects/tasks/payroll | DB tests (`phase0`) |
| `BUG-07` | CRITICAL | Blocked self-edit of `dept`/`team`/`manager`/`branch`/`entity`/`designation`/`title`/`joined_date`/`work_hours` + cycle detection | DB tests (`phase0`/`phase1`) |
| `BUG-08` | CRITICAL | Checked & threw Supabase `{ error }` across `hrms2026Service.ts` + UI error states | Unit tests |
| `BUG-09` | HIGH | Server-timestamped attendance logs + tamper lock + regularisation-only edits | DB tests (`phase0`/`phase2`) |
| `BUG-10` | HIGH | Expense `WITH CHECK`, anti-self-approval, terminal immutability + manager UI enabled | DB tests (`phase0`) |
| `BUG-11` | HIGH | `hr_documents` ack-only trigger protecting `title`/`mandatory`/`category`/`user_id` | DB tests (`phase0`) |
| `BUG-12` | HIGH | Closed `send_notification()` `NULL` context spam bypass | DB tests (`phase0`) |
| `BUG-13` | HIGH | Revoked client `INSERT`/`UPDATE`/`DELETE` on `audit_logs`; append-only trigger + `_write_audit_log()` | DB tests (`phase0`) |
| `BUG-14` | HIGH | Rewrote `VisualOrgTreeCanvas` to cycle-safe BFS over `profiles.managerId` | Unit tests |
| `BUG-15` | HIGH | Fixed `nexus-ai` `knowledge_documents` join to `knowledge_categories(name)` | Unit tests |
| `BUG-16` | HIGH | Gated `account_status` edits in `HROperationsScreen.tsx` to admin/super_admin | Unit tests |
| `BUG-17` | MEDIUM | `payslips.payroll_run_id` FK, locked payroll trigger, dynamic org header, DB holidays, local date utils, employee onboarding read policy | DB + Unit tests |
| `BUG-18` | MEDIUM | Removed hardcoded bootstrap emails from `handle_new_user()`, rebranded Sentio Mind → Atlas OS | DB + Unit tests |
| `BUG-19` | MEDIUM | CI runs on feature branches (`feat/**`, `fix/**`, `redesign-*`) and executes `npm run test:db` | `.github/workflows/ci.yml` |
| `BUG-20` | HIGH | Fixed non-hex UUIDs (`t1111...` → `e1111...`) in `003_seed_data.sql` | Clean-DB tests |
| `BUG-21` | HIGH | Guarded `project_doubts` policy block in `007_authz_hardening.sql` | Clean-DB tests |

---

## 2. Multi-Tenant Isolation Model
Every tenant-owned table (all baseline tables from `001`–`031` plus all new tables from `033`–`036`) enforces:
```sql
CREATE POLICY tenant_isolation ON public.<table>
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id())
  WITH CHECK (organisation_id = public.current_org_id());
```
Because PostgreSQL ANDs `RESTRICTIVE` policies with every permissive policy, no permissive rule can leak rows across organisations. `current_org_id()` validates any JWT `org_id` claim against `public.org_memberships` — spoofed claims are ignored and denied.

Storage (`storage.objects`) applies a restrictive tenant-prefix rule matching `split_part(name, '/', 1) = current_org_id()::text`, paired with `filesService.ts` MIME whitelist and `${orgId}/${userId}/...` upload paths.

---

## 3. Tested Negative Scenarios
- Org A admin reading Org B profiles, departments, or same-period payroll runs → **0 rows**.
- Org A admin spoofing `org_id = ORG_B` JWT claim → **0 rows**.
- Org A user inserting row tagged `organisation_id = ORG_B` → **rejected**.
- Client changing `profiles.organisation_id` → **rejected**.
- Peer reading another employee's `employee_statutory_ids` or calling `get_employee_sensitive_masked()` → **0 rows / rejected** (authorized HR read writes `SENSITIVE_PII_VIEWED` audit log).
- Employee modifying own `attendance_regularisations` to `approved` → **0 rows (blocked by RLS + trigger)**.
- Employee self-approving workflow instance → **rejected (`Self-approval is forbidden`)**.
- HR/Admin mutating or recalculating locked/disbursed payroll run or payslips → **rejected**.
- Client inserting/tampering `audit_logs`, `domain_events`, `notification_deliveries`, `webhook_deliveries`, `employment_history`, `leave_balance_ledger`, `document_acknowledgements` → **permission denied / append-only exception**.
- Employee reading internal HR helpdesk comments → **filtered out by RLS**.
- Non-admin creating `api_keys` → **rejected**.
- Secret scanner (`npm run check-secrets`) → **0 leaked server secrets**.

---

## 4. External Verification Still Required Before Production
These items cannot be verified in an offline local environment without live credentials/infrastructure:
1. Full PostgreSQL 15+ `btree_gist` exclusion constraint in `028_leave_realtime_and_conflicts.sql`.
2. Live Supabase Storage signed URL upload/download roundtrip with S3 backend.
3. Live SMTP / `RESEND_API_KEY` email delivery & bounce handling in `notifications-worker`.
4. Live Supabase Auth email links (`/reset`, `/invite`), TOTP MFA QR enrollment, and optional SAML/OIDC SSO.
5. Live `google-integration` OAuth, `nexus-ai` (`GROQ_API_KEY`), and `Leadwise` connector API tests.
6. `pg_cron` scheduling of SLA escalations, overdue reminders, and outbox workers.
